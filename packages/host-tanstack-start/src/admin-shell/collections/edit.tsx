/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { useState } from 'react'

import {
  beginActionRestore,
  claimSaveAttempt,
  type EditorViewStateStore,
  FormRenderer,
} from '@byline/admin/react'
import type {
  CollectionAdminConfig,
  MultiCollectionDefinition,
  UnavailableBlock,
} from '@byline/core'
import {
  getDefaultStatus,
  getDocumentRepairRequiredDetails,
  getWorkflow,
  getWorkflowStatuses,
  validateStatusTransition,
} from '@byline/core'
import { getDocumentHookCommittedDetails } from '@byline/core/services'
import type { AnyCollectionSchemaTypes } from '@byline/core/zod-schemas'
import { useTranslation } from '@byline/i18n/react'
import { Container, Section, useToastManager } from '@byline/ui/react'

import { getAdminRoutePath } from '../../routes/admin-path.js'
import { clearListReturnState } from '../../routes/list-return-storage.js'
import {
  cancelCollectionDocumentScheduledPublish,
  confirmCollectionDocumentScheduledPublish,
  copyDocumentToLocale,
  deleteDocument,
  deleteDocumentLocale,
  duplicateCollectionDocument,
  hasCommittedDocumentHookFailure,
  hasDeleteSideEffectFailures,
  scheduleCollectionDocumentPublish,
  unpublishDocument,
  updateCollectionDocumentWithPatches,
  updateDocumentStatus,
} from '../../server-fns/collections/index.js'
import { useNavigate } from '../chrome/loose-router.js'
import { describeMutationFailure } from '../describe-mutation-failure.js'
import { useDocumentMutationState } from '../document-mutation-state.js'
import { useTanStackNavigationGuard } from './tanstack-navigation-guard.js'
import { ViewMenu } from './view-menu.js'
import type { SerializedDocumentPublishSchedule } from '../../server-fns/collections/index.js'
import type { ContentLocaleOption } from './view-menu.js'

type EditState = {
  status: 'success' | 'warning' | 'failed' | 'busy' | 'idle'
  message: string
}

export const EditView = ({
  collectionDefinition,
  adminConfig,
  initialData: loadedData,
  locale,
  contentLocales,
  defaultContentLocale,
  returnSearch,
  viewState,
}: {
  collectionDefinition: MultiCollectionDefinition
  adminConfig?: CollectionAdminConfig
  initialData: AnyCollectionSchemaTypes['UpdateType']
  locale?: string
  contentLocales: ReadonlyArray<ContentLocaleOption>
  defaultContentLocale: string
  /** URL-encoded list search state to return to on close — see list-return-state.ts. */
  returnSearch?: Record<string, unknown>
  /** In-memory view state owned by the route for this editing visit. */
  viewState?: EditorViewStateStore
}) => {
  const mutation = useDocumentMutationState(loadedData)
  const initialData = mutation.document ?? loadedData
  const toastManager = useToastManager()
  const { t } = useTranslation('byline-admin')
  const [_editState, setEditState] = useState<EditState>({
    status: 'idle',
    message: '',
  })
  const navigate = useNavigate()
  const { labels, path, fields } = collectionDefinition
  const singular = labels.singular
  const singularLower = singular.toLowerCase()

  // Compute the next forward workflow status for the status button.
  const workflowStatuses = getWorkflowStatuses(collectionDefinition)
  // biome-ignore lint/suspicious/noExplicitAny: storage shape
  const currentStatus = (initialData as any)?.status ?? getDefaultStatus(collectionDefinition)
  const currentIndex = workflowStatuses.findIndex((s) => s.name === currentStatus)
  const nextStatus =
    currentIndex !== -1 && currentIndex < workflowStatuses.length - 1
      ? workflowStatuses[currentIndex + 1]
      : undefined
  const scheduledPublicationEnabled =
    // biome-ignore lint/suspicious/noExplicitAny: host-only loader metadata
    (initialData as any)?._scheduledPublicationEnabled === true
  const canSchedulePublication =
    // biome-ignore lint/suspicious/noExplicitAny: host-only loader metadata
    (initialData as any)?._canSchedulePublication === true
  // biome-ignore lint/suspicious/noExplicitAny: host-only loader metadata
  const scheduledPublication = ((initialData as any)?._scheduledPublish ??
    null) as SerializedDocumentPublishSchedule | null
  const publishTransitionValid =
    currentStatus !== 'published' &&
    getWorkflowStatuses(collectionDefinition).length > 1 &&
    validateStatusTransition(getWorkflow(collectionDefinition), currentStatus, 'published').valid
  const canArmSchedule =
    scheduledPublicationEnabled && canSchedulePublication && publishTransitionValid

  const notifyScheduleSuspended = () => {
    if (scheduledPublication?.state !== 'armed') return
    toastManager.add({
      title: t('scheduledPublication.toast.suspendedTitle'),
      description: t('scheduledPublication.toast.suspendedDescription'),
      data: { intent: 'warning', iconType: 'warning', icon: true, close: true },
    })
  }

  const notifyCommittedHookFailure = () => {
    const description = t('collections.save.hookFailedDescription')
    toastManager.add({
      title: t('collections.save.hookFailedToast'),
      description,
      data: { intent: 'warning', iconType: 'warning', icon: true, close: true },
    })
    setEditState({ status: 'warning', message: description })
  }

  // The content locale this view shows; in-visit navigations record it as
  // their starting locale.
  const currentLocale = locale ?? defaultContentLocale

  const handleLocaleChange = (newLocale: string) => {
    beginActionRestore(viewState, { role: 'action:locale', fromLocale: currentLocale }).record({
      toLocale: newLocale,
    })
    navigate({
      to: getAdminRoutePath('collections', '$collection', '$id'),
      params: { collection: path, id: String(initialData.id) },
      search: (prev: Record<string, unknown>) => ({ ...prev, locale: newLocale }),
      resetScroll: false,
    })
  }

  const handleStatusChange = async (status: string) => {
    // Claimed before the first await, so moving on during the request discards it.
    const action = beginActionRestore(viewState, {
      role: 'action:status',
      fromLocale: currentLocale,
    })
    try {
      mutation.assertWritable()
      const result = await updateDocumentStatus({
        data: {
          expectedRevision: mutation.expectedRevision(),
          collection: path,
          id: String(initialData.id),
          status,
        },
      })
      mutation.adopt(result)
      const description = t('collections.edit.statusChangedDescription', { status })
      toastManager.add({
        title: t('collections.edit.statusUpdateTitle', { label: singular }),
        description,
        data: {
          intent: 'success',
          iconType: 'success',
          icon: true,
          close: true,
        },
      })
      setEditState({ status: 'success', message: description })
      // Refresh the page to reflect the new status.
      action.record({ expectedRevision: result.revision })
      navigate({
        to: getAdminRoutePath('collections', '$collection', '$id'),
        params: { collection: path, id: String(initialData.id) },
        search: (prev: Record<string, unknown>) => ({ ...prev }),
        resetScroll: false,
      })
    } catch (err) {
      const handled = mutation.report(err)
      if (handled === 'blocked') throw err
      if (handled === 'committed') {
        notifyCommittedHookFailure()
        reloadDocument()
        return
      }
      console.error('Status change error:', err)
      const description = t('collections.edit.statusChangeFailedDescription', {
        message: t('documentConcurrency.failed'),
      })
      toastManager.add({
        title: t('collections.edit.statusUpdateTitle', { label: singular }),
        description,
        data: {
          intent: 'danger',
          iconType: 'danger',
          icon: true,
          close: true,
        },
      })
      setEditState({ status: 'failed', message: description })
    }
  }

  const reloadDocument = () => {
    navigate({
      to: getAdminRoutePath('collections', '$collection', '$id'),
      params: { collection: path, id: String(initialData.id) },
      search: (prev: Record<string, unknown>) => ({ ...prev }),
      resetScroll: false,
    })
  }

  const handleSchedulePublication = async ({ publishAt }: { publishAt: string }) => {
    const action = beginActionRestore(viewState, {
      role: 'action:schedule',
      fromLocale: currentLocale,
    })
    try {
      mutation.assertWritable()
      const result = await scheduleCollectionDocumentPublish({
        data: {
          expectedRevision: mutation.expectedRevision(),
          collection: path,
          id: String(initialData.id),
          publishAt,
          expectedVersionId: String(initialData.versionId),
        },
      })
      mutation.adopt(result)
      toastManager.add({
        title: t('scheduledPublication.toast.scheduledTitle'),
        description: t('scheduledPublication.toast.scheduledDescription'),
        data: { intent: 'success', iconType: 'success', icon: true, close: true },
      })
      action.record({ expectedRevision: result.revision })
      reloadDocument()
    } catch (err) {
      const handled = mutation.report(err)
      if (handled === 'blocked') throw err
      if (handled === 'committed') {
        notifyCommittedHookFailure()
        reloadDocument()
        return
      }
      toastManager.add({
        title: t('scheduledPublication.toast.failedTitle'),
        description: t('documentConcurrency.failed'),
        data: { intent: 'danger', iconType: 'danger', icon: true, close: true },
      })
      throw err
    }
  }

  const handleConfirmScheduledPublication = async () => {
    const action = beginActionRestore(viewState, {
      role: 'action:schedule',
      fromLocale: currentLocale,
    })
    try {
      mutation.assertWritable()
      const result = await confirmCollectionDocumentScheduledPublish({
        data: {
          expectedRevision: mutation.expectedRevision(),
          collection: path,
          id: String(initialData.id),
          expectedVersionId: String(initialData.versionId),
        },
      })
      mutation.adopt(result)
      toastManager.add({
        title: t('scheduledPublication.toast.confirmedTitle'),
        description: t('scheduledPublication.toast.confirmedDescription'),
        data: { intent: 'success', iconType: 'success', icon: true, close: true },
      })
      action.record({ expectedRevision: result.revision })
      reloadDocument()
    } catch (err) {
      const handled = mutation.report(err)
      if (handled === 'blocked') throw err
      if (handled === 'committed') {
        notifyCommittedHookFailure()
        reloadDocument()
        return
      }
      toastManager.add({
        title: t('scheduledPublication.toast.failedTitle'),
        description: t('documentConcurrency.failed'),
        data: { intent: 'danger', iconType: 'danger', icon: true, close: true },
      })
      throw err
    }
  }

  const handleCancelScheduledPublication = async () => {
    const action = beginActionRestore(viewState, {
      role: 'action:schedule',
      fromLocale: currentLocale,
    })
    try {
      mutation.assertWritable()
      const result = await cancelCollectionDocumentScheduledPublish({
        data: {
          expectedRevision: mutation.expectedRevision(),
          collection: path,
          id: String(initialData.id),
        },
      })
      mutation.adopt({ ...result, documentId: String(initialData.id) })
      const cancelled = result.status === 'cancelled'
      toastManager.add({
        title: cancelled
          ? t('scheduledPublication.toast.cancelledTitle')
          : t('scheduledPublication.toast.cancelLostTitle'),
        description: cancelled
          ? t('scheduledPublication.toast.cancelledDescription')
          : t('scheduledPublication.toast.cancelLostDescription'),
        data: {
          intent: cancelled ? 'success' : 'warning',
          iconType: cancelled ? 'success' : 'warning',
          icon: true,
          close: true,
        },
      })
      action.record({ expectedRevision: result.revision })
      reloadDocument()
    } catch (err) {
      const handled = mutation.report(err)
      if (handled === 'blocked') throw err
      if (handled === 'committed') {
        notifyCommittedHookFailure()
        reloadDocument()
        return
      }
      toastManager.add({
        title: t('scheduledPublication.toast.failedTitle'),
        description: t('documentConcurrency.failed'),
        data: { intent: 'danger', iconType: 'danger', icon: true, close: true },
      })
      throw err
    }
  }

  // Published version metadata — attached by getCollectionDocument when a
  // published version exists behind the current draft.
  // biome-ignore lint/suspicious/noExplicitAny: storage shape
  const publishedVersion = (initialData as any)?._publishedVersion ?? null

  // Schema-mismatch warnings — attached by getCollectionDocument when the
  // document was loaded leniently (admin edit path) and at least one
  // orphan row was skipped because the collection schema has moved on
  // since the document was written.
  // biome-ignore lint/suspicious/noExplicitAny: storage shape
  const unavailableBlocks = (initialData as any)?._unavailableBlocks as
    | UnavailableBlock[]
    | undefined
  const restoreWarnings = (initialData as any)?._restoreWarnings as string[] | undefined

  const handleUnpublish = async () => {
    const action = beginActionRestore(viewState, {
      role: 'action:unpublish',
      fromLocale: currentLocale,
    })
    try {
      mutation.assertWritable()
      const result = await unpublishDocument({
        data: {
          expectedRevision: mutation.expectedRevision(),
          collection: path,
          id: String(initialData.id),
        },
      })
      mutation.adopt(result)
      const description = t('collections.edit.unpublishedDescription')
      toastManager.add({
        title: t('collections.edit.unpublishTitle', { label: singular }),
        description,
        data: {
          intent: 'success',
          iconType: 'success',
          icon: true,
          close: true,
        },
      })
      setEditState({ status: 'success', message: description })
      action.record({ expectedRevision: result.revision })
      navigate({
        to: getAdminRoutePath('collections', '$collection', '$id'),
        params: { collection: path, id: String(initialData.id) },
        search: (prev: Record<string, unknown>) => ({ ...prev }),
        resetScroll: false,
      })
    } catch (err) {
      const handled = mutation.report(err)
      if (handled === 'blocked') throw err
      if (handled === 'committed') {
        notifyCommittedHookFailure()
        reloadDocument()
        return
      }
      console.error('Unpublish error:', err)
      const description = t('collections.edit.unpublishFailedDescription', {
        message: t('documentConcurrency.failed'),
      })
      toastManager.add({
        title: t('collections.edit.unpublishTitle', { label: singular }),
        description,
        data: {
          intent: 'danger',
          iconType: 'danger',
          icon: true,
          close: true,
        },
      })
      setEditState({ status: 'failed', message: description })
    }
  }

  const handleDuplicate = async () => {
    try {
      mutation.assertWritable()
      const result = await duplicateCollectionDocument({
        data: {
          expectedRevision: mutation.expectedRevision(),
          collection: path,
          id: String(initialData.id),
        },
      })
      if (hasCommittedDocumentHookFailure(result)) {
        notifyCommittedHookFailure()
        navigate({
          to: getAdminRoutePath('collections', '$collection', '$id'),
          params: { collection: path, id: result.documentId },
          search: (prev: Record<string, unknown>) => ({ ...prev }),
        })
        return
      }
      const description = result.pathRetried
        ? t('collections.edit.duplicatedAutoPathDescription', { path: result.newPath })
        : t('collections.edit.duplicatedPathDescription', { path: result.newPath })
      toastManager.add({
        title: t('collections.edit.duplicatedTitle', { label: singular }),
        description,
        data: {
          intent: 'success',
          iconType: 'success',
          icon: true,
          close: true,
        },
      })
      setEditState({
        status: 'success',
        message: t('collections.edit.duplicatedSuccessMessage', { label: singular }),
      })
      // Navigate to the new document's edit view. Threads the current
      // search (including `from`) forward so closing the duplicate
      // returns to the originating list.
      navigate({
        to: getAdminRoutePath('collections', '$collection', '$id'),
        params: { collection: path, id: result.documentId },
        search: (prev: Record<string, unknown>) => ({ ...prev }),
      })
    } catch (err) {
      const handled = mutation.report(err)
      if (handled === 'blocked') throw err
      if (handled === 'committed') {
        notifyCommittedHookFailure()
        reloadDocument()
        return
      }
      console.error('Duplicate error:', err)
      const description = t('collections.edit.duplicateFailedDescription', {
        message: describeMutationFailure(err, t),
      })
      toastManager.add({
        title: t('collections.edit.duplicateTitle', { label: singular }),
        description,
        data: {
          intent: 'danger',
          iconType: 'danger',
          icon: true,
          close: true,
        },
      })
      setEditState({ status: 'failed', message: description })
    }
  }

  const handleCopyToLocale = async ({
    targetLocale,
    overwrite,
  }: {
    targetLocale: string
    overwrite: boolean
  }) => {
    const action = beginActionRestore(viewState, {
      role: 'action:copy-locale',
      fallbackRole: 'action:locale',
      fromLocale: currentLocale,
    })
    try {
      mutation.assertWritable()
      const result = await copyDocumentToLocale({
        data: {
          expectedRevision: mutation.expectedRevision(),
          collection: path,
          id: String(initialData.id),
          sourceLocale: locale ?? defaultContentLocale,
          targetLocale,
          overwrite,
        },
      })
      mutation.adopt(result)
      if (hasCommittedDocumentHookFailure(result)) {
        mutation.reportCommitted(result)
        notifyCommittedHookFailure()
        notifyScheduleSuspended()
        action.record({ toLocale: targetLocale, expectedRevision: result.revision })
        navigate({
          to: getAdminRoutePath('collections', '$collection', '$id'),
          params: { collection: path, id: String(initialData.id) },
          search: (prev: Record<string, unknown>) => ({ ...prev, locale: targetLocale }),
          resetScroll: false,
        })
        return
      }
      const sourceLabel =
        contentLocales.find((l) => l.code === result.sourceLocale)?.label ?? result.sourceLocale
      const targetLabel =
        contentLocales.find((l) => l.code === result.targetLocale)?.label ?? result.targetLocale
      const description =
        result.fieldsUpdated > 0
          ? t('collections.edit.copiedFieldsDescription', {
              count: result.fieldsUpdated,
              source: sourceLabel,
              target: targetLabel,
            })
          : t('collections.edit.copiedNoFieldsDescription', {
              source: sourceLabel,
              target: targetLabel,
            })
      toastManager.add({
        title: t('collections.edit.copyToLocaleTitle', { label: singular }),
        description,
        data: {
          intent: 'success',
          iconType: 'success',
          icon: true,
          close: true,
        },
      })
      notifyScheduleSuspended()
      setEditState({
        status: 'success',
        message: t('collections.edit.copiedSuccessMessage', {
          source: sourceLabel,
          target: targetLabel,
        }),
      })
      // Switch the form to the target locale so the editor sees the
      // copied content immediately.
      action.record({ toLocale: targetLocale, expectedRevision: result.revision })
      navigate({
        to: getAdminRoutePath('collections', '$collection', '$id'),
        params: { collection: path, id: String(initialData.id) },
        search: (prev: Record<string, unknown>) => ({ ...prev, locale: targetLocale }),
        resetScroll: false,
      })
    } catch (err) {
      const handled = mutation.report(err)
      if (handled === 'blocked') throw err
      if (handled === 'committed') {
        notifyCommittedHookFailure()
        reloadDocument()
        return
      }
      console.error('Copy to locale error:', err)
      const description = t('collections.edit.copyFailedDescription', {
        message: describeMutationFailure(err, t),
      })
      toastManager.add({
        title: t('collections.edit.copyToLocaleTitle', { label: singular }),
        description,
        data: {
          intent: 'danger',
          iconType: 'danger',
          icon: true,
          close: true,
        },
      })
      setEditState({ status: 'failed', message: description })
    }
  }

  const handleDeleteLocale = async ({ targetLocale }: { targetLocale: string }) => {
    const action = beginActionRestore(viewState, {
      role: 'action:delete-locale',
      fallbackRole: 'action:locale',
      fromLocale: currentLocale,
    })
    try {
      mutation.assertWritable()
      const result = await deleteDocumentLocale({
        data: {
          expectedRevision: mutation.expectedRevision(),
          collection: path,
          id: String(initialData.id),
          locale: targetLocale,
        },
      })
      mutation.adopt(result)
      if (hasCommittedDocumentHookFailure(result)) {
        mutation.reportCommitted(result)
        notifyCommittedHookFailure()
        notifyScheduleSuspended()
        action.record({ toLocale: defaultContentLocale, expectedRevision: result.revision })
        navigate({
          to: getAdminRoutePath('collections', '$collection', '$id'),
          params: { collection: path, id: String(initialData.id) },
          search: (prev: Record<string, unknown>) => ({ ...prev, locale: defaultContentLocale }),
          resetScroll: false,
        })
        return
      }
      const targetLabel =
        contentLocales.find((l) => l.code === result.locale)?.label ?? result.locale
      const description = t('collections.edit.deletedLocaleDescription', {
        label: singular,
        locale: targetLabel,
      })
      toastManager.add({
        title: t('collections.edit.deleteLocaleTitle', { label: singular }),
        description,
        data: {
          intent: 'success',
          iconType: 'success',
          icon: true,
          close: true,
        },
      })
      notifyScheduleSuspended()
      setEditState({ status: 'success', message: description })
      // The deleted locale may be the one being viewed — land on the default
      // locale (which always survives) so the loader re-fetches a valid view.
      action.record({ toLocale: defaultContentLocale, expectedRevision: result.revision })
      navigate({
        to: getAdminRoutePath('collections', '$collection', '$id'),
        params: { collection: path, id: String(initialData.id) },
        search: (prev: Record<string, unknown>) => ({ ...prev, locale: defaultContentLocale }),
        resetScroll: false,
      })
    } catch (err) {
      const handled = mutation.report(err)
      if (handled === 'blocked') throw err
      if (handled === 'committed') {
        notifyCommittedHookFailure()
        reloadDocument()
        return
      }
      console.error('Delete locale error:', err)
      const description = t('collections.edit.deleteLocaleFailedDescription', {
        message: t('documentConcurrency.failed'),
      })
      toastManager.add({
        title: t('collections.edit.deleteLocaleTitle', { label: singular }),
        description,
        data: {
          intent: 'danger',
          iconType: 'danger',
          icon: true,
          close: true,
        },
      })
      setEditState({ status: 'failed', message: description })
    }
  }

  const handleDelete = async () => {
    try {
      mutation.assertWritable()
      const result = await deleteDocument({
        data: {
          expectedRevision: mutation.expectedRevision(),
          collection: path,
          id: String(initialData.id),
        },
      })
      if (result.scheduledPublicationsNeedReconfirmation) {
        toastManager.add({
          title: t('documentConcurrency.schedulesTitle'),
          description: (
            <>
              <p>{t('documentConcurrency.schedules')}</p>
              <a href={getAdminRoutePath('scheduled-publications')}>
                {t('documentConcurrency.reviewSchedules')}
              </a>
            </>
          ),
          data: { intent: 'warning', iconType: 'warning', icon: true, close: true },
        })
      }
      const hasSideEffectFailures = hasDeleteSideEffectFailures(result)
      const description = hasSideEffectFailures
        ? t('collections.edit.deletedWithWarningsDescription', { label: singular })
        : t('collections.edit.deletedDescription', { label: singular })
      toastManager.add({
        title: t('collections.edit.deleteTitle', { label: singular }),
        description,
        data: {
          intent: hasSideEffectFailures ? 'warning' : 'success',
          iconType: hasSideEffectFailures ? 'warning' : 'success',
          icon: true,
          close: true,
        },
      })
      setEditState({
        status: hasSideEffectFailures ? 'warning' : 'success',
        message: description,
      })
      // Navigate back to the collection list after deletion. The return
      // target has now been consumed — clear the stored fallback so a later
      // visit doesn't resurrect a stale list position.
      clearListReturnState(path, String(initialData.id))
      navigate({
        to: getAdminRoutePath('collections', '$collection'),
        params: { collection: path },
        search: returnSearch,
      })
    } catch (err) {
      const handled = mutation.report(err)
      if (handled === 'blocked') throw err
      if (handled === 'committed') {
        notifyCommittedHookFailure()
        reloadDocument()
        return
      }
      console.error('Delete error:', err)
      const description = t('collections.edit.deleteFailedDescription', {
        message: t('documentConcurrency.failed'),
      })
      toastManager.add({
        title: t('collections.edit.deleteTitle', { label: singular }),
        description,
        data: {
          intent: 'danger',
          iconType: 'danger',
          icon: true,
          close: true,
        },
      })
      setEditState({ status: 'failed', message: description })
    }
  }

  const handleSubmit = async ({
    data: _data,
    patches,
    contentDirty,
    pathDirty,
    systemPath,
    availableLocalesDirty,
    systemAvailableLocales,
  }: {
    // biome-ignore lint/suspicious/noExplicitAny: data is collection-specific
    data: any
    // biome-ignore lint/suspicious/noExplicitAny: patches list shape
    patches: any[]
    /** Document field data / patches changed → versioned write. */
    contentDirty: boolean
    /** Path widget changed → non-versioned direct write. */
    pathDirty: boolean
    systemPath?: string | null
    /** Available-locales widget changed → non-versioned direct write. */
    availableLocalesDirty: boolean
    systemAvailableLocales?: string[]
  }) => {
    // Claimed before the first await: this save attempt's restoration
    // receipt, which a late callback from an older attempt cannot touch.
    const saveAttempt = claimSaveAttempt(viewState)
    try {
      mutation.assertWritable()
      const result = await updateCollectionDocumentWithPatches({
        data: {
          collection: path,
          id: String(initialData.id),
          expectedRevision: mutation.expectedRevision(),
          patches: contentDirty ? patches : [],
          locale,
          ...(pathDirty ? { path: systemPath ?? null } : {}),
          ...(availableLocalesDirty ? { availableLocales: systemAvailableLocales ?? [] } : {}),
        },
      })
      mutation.adopt(result)
      saveAttempt.expectRefresh(result)
      const hookFailed = hasCommittedDocumentHookFailure(result)
      if (hookFailed) {
        // Same inline warning, and the same focus on it after the refresh,
        // as a thrown committed-hook error.
        saveAttempt.markSaveWarning()
        mutation.reportCommitted(result)
      }
      if (
        (contentDirty || pathDirty || availableLocalesDirty) &&
        scheduledPublication?.state === 'armed'
      ) {
        notifyScheduleSuspended()
      }

      const description = hookFailed
        ? t('collections.save.hookFailedDescription')
        : t('collections.edit.updatedDescription', { label: singularLower })
      toastManager.add({
        title: hookFailed
          ? t('collections.save.hookFailedToast')
          : t('collections.edit.updateTitle', { label: singular }),
        description,
        data: {
          intent: hookFailed ? 'warning' : 'success',
          iconType: hookFailed ? 'warning' : 'success',
          icon: true,
          close: true,
        },
      })

      setEditState({ status: hookFailed ? 'warning' : 'success', message: description })

      // Re-navigate to the same route so the loader re-fetches the document.
      // The new version will have a fresh version ID, the collection's default
      // workflow status, and updated publishedVersion metadata.
      navigate({
        to: getAdminRoutePath('collections', '$collection', '$id'),
        params: { collection: path, id: String(initialData.id) },
        search: (prev: Record<string, unknown>) => ({ ...prev }),
        // Every write above has succeeded. FormRenderer clears its dirty
        // baseline after this handler returns, so bypass the guard during the
        // intentional post-save refresh rather than racing that state update.
        ignoreBlocker: true,
        // Save restoration re-anchors the working target after the refresh.
        resetScroll: false,
      })
    } catch (err) {
      const handled = mutation.report(err)
      if (handled === 'blocked') throw err
      if (handled === 'committed') {
        // The warning decision belongs to this save attempt, before reload.
        saveAttempt.markSaveWarning()
        const committed = getDocumentHookCommittedDetails(err)
        if (committed) saveAttempt.expectRefresh(committed)
        notifyCommittedHookFailure()
        reloadDocument()
        return
      }
      console.error('Network error:', err)
      const description = getDocumentRepairRequiredDetails(err)
        ? t('forms.storedContentRequiresRepair')
        : t('collections.edit.updateFailedDescription', { label: singularLower })
      toastManager.add({
        title: t('collections.edit.updateTitle', { label: singular }),
        description,
        data: {
          intent: 'danger',
          iconType: 'danger',
          icon: true,
          close: true,
        },
      })

      setEditState({ status: 'failed', message: description })

      // Rethrow so FormRenderer keeps the form dirty. The toast above has
      // already told the editor what went wrong.
      throw err
    }
  }

  return (
    <Section>
      <Container>
        <FormRenderer
          viewState={viewState}
          mutationIssue={mutation.issue}
          mutationsBlocked={mutation.blocked}
          observedRevision={mutation.revision}
          onMutationError={mutation.report}
          onTreeMutationCommitted={mutation.adopt}
          scheduledPublicationsNeedReconfirmation={mutation.scheduleNotice}
          scheduledPublicationsHref={getAdminRoutePath('scheduled-publications')}
          mode="edit"
          fields={fields}
          onSubmit={handleSubmit}
          initialData={initialData}
          adminConfig={adminConfig}
          useAsTitle={collectionDefinition.useAsTitle}
          useAsPath={collectionDefinition.useAsPath}
          advertiseLocales={collectionDefinition.advertiseLocales}
          tree={collectionDefinition.tree === true}
          headingLabel={labels.singular}
          initialLocale={locale}
          effectiveContentLocale={currentLocale}
          onLocaleChange={handleLocaleChange}
          useNavigationGuard={useTanStackNavigationGuard}
          headerSlot={
            <ViewMenu
              collection={path}
              documentId={String(initialData.id)}
              activeView="edit"
              locale={locale}
              contentLocales={contentLocales}
              defaultContentLocale={defaultContentLocale}
              adminConfig={adminConfig}
              // initialData is the loaded ClientDocument-shaped record (id +
              // path + status + fields) — exactly what PreviewDocument needs.
              // biome-ignore lint/suspicious/noExplicitAny: storage shape
              doc={initialData as any}
            />
          }
          onStatusChange={handleStatusChange}
          onUnpublish={publishedVersion ? handleUnpublish : undefined}
          scheduledPublication={scheduledPublication}
          onSchedulePublication={canArmSchedule ? handleSchedulePublication : undefined}
          onConfirmScheduledPublication={
            canArmSchedule && scheduledPublication?.state === 'needs_reconfirm'
              ? handleConfirmScheduledPublication
              : undefined
          }
          onCancelScheduledPublication={
            scheduledPublication != null ? handleCancelScheduledPublication : undefined
          }
          onDelete={handleDelete}
          onDuplicate={handleDuplicate}
          onCopyToLocale={handleCopyToLocale}
          onDeleteLocale={handleDeleteLocale}
          contentLocales={contentLocales}
          publishedVersion={publishedVersion}
          restoreWarnings={restoreWarnings}
          unavailableBlocks={unavailableBlocks}
          nextStatus={nextStatus}
          workflowStatuses={workflowStatuses}
          onCancel={() => {
            // Close consumes the return target — clear the stored fallback so
            // re-opening this document later degrades to the bare list unless
            // a fresh `from` is supplied.
            clearListReturnState(path, String(initialData.id))
            navigate({
              to: getAdminRoutePath('collections', '$collection'),
              params: { collection: path },
              search: returnSearch,
            })
          }}
          collectionPath={path}
        />
      </Container>
    </Section>
  )
}
