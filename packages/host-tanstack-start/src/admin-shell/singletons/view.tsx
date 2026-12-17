'use client'

/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { useRouter } from '@tanstack/react-router'

import {
  beginActionRestore,
  claimSaveAttempt,
  type EditorViewStateStore,
  FormRenderer,
} from '@byline/admin/react'
import type { SingletonAdminConfig, SingletonDefinition, UnavailableBlock } from '@byline/core'
import {
  getDefaultStatus,
  getDocumentRepairRequiredDetails,
  getWorkflow,
  getWorkflowStatuses,
  validateStatusTransition,
} from '@byline/core'
import { getDocumentHookCommittedDetails } from '@byline/core/services'
import { useTranslation } from '@byline/i18n/react'
import { Container, Section, useToastManager } from '@byline/ui/react'

import { getAdminRoutePath } from '../../routes/admin-path.js'
import {
  hasCommittedDocumentHookFailure,
  type SerializedDocumentPublishSchedule,
} from '../../server-fns/collections/index.js'
import {
  cancelSingletonScheduledPublish,
  changeSingletonStatus,
  confirmSingletonScheduledPublish,
  copySingletonToLocale,
  scheduleSingletonPublish,
  unpublishSingleton,
  updateSingleton,
} from '../../server-fns/singletons/index.js'
import { useNavigate } from '../chrome/loose-router.js'
import { useTanStackNavigationGuard } from '../collections/tanstack-navigation-guard.js'
import { describeMutationFailure } from '../describe-mutation-failure.js'
import { useDocumentMutationState } from '../document-mutation-state.js'
import { SingletonViewMenu } from './view-menu.js'
import type { ContentLocaleOption } from '../collections/view-menu.js'

type SingletonDocument = Record<string, any> & {
  id: string
  status: string
  fields: Record<string, any>
}

export function SingletonView({
  singletonDefinition,
  adminConfig,
  document: loadedDocument,
  initialData,
  locale,
  contentLocales,
  defaultContentLocale,
  viewState,
}: {
  singletonDefinition: SingletonDefinition
  adminConfig?: SingletonAdminConfig
  document: SingletonDocument | null
  /** Schema defaults resolved by the server-side route loader for an empty slot. */
  initialData?: Record<string, any>
  locale?: string
  contentLocales: ReadonlyArray<ContentLocaleOption>
  defaultContentLocale: string
  /** In-memory view state owned by the route for this editing visit. */
  viewState?: EditorViewStateStore
}) {
  const mutation = useDocumentMutationState(loadedDocument)
  const document = mutation.document ?? null
  const router = useRouter()
  const navigate = useNavigate()
  const toastManager = useToastManager()
  const { t } = useTranslation('byline-admin')
  const { path, label, fields } = singletonDefinition

  const workflowStatuses = getWorkflowStatuses(singletonDefinition)
  const currentStatus = document?.status ?? getDefaultStatus(singletonDefinition)
  const currentIndex = workflowStatuses.findIndex((status) => status.name === currentStatus)
  const nextStatus =
    currentIndex !== -1 && currentIndex < workflowStatuses.length - 1
      ? workflowStatuses[currentIndex + 1]
      : undefined
  const publishedVersion = document?._publishedVersion ?? null
  const unavailableBlocks = document?._unavailableBlocks as UnavailableBlock[] | undefined
  const restoreWarnings = document?._restoreWarnings as string[] | undefined
  const scheduledPublicationEnabled = document?._scheduledPublicationEnabled === true
  const canSchedulePublication = document?._canSchedulePublication === true
  const scheduledPublication = (document?._scheduledPublish ??
    null) as SerializedDocumentPublishSchedule | null
  const publishTransitionValid =
    document != null &&
    currentStatus !== 'published' &&
    workflowStatuses.length > 1 &&
    validateStatusTransition(getWorkflow(singletonDefinition), currentStatus, 'published').valid
  const canArmSchedule =
    scheduledPublicationEnabled && canSchedulePublication && publishTransitionValid

  // The empty singleton is a create form and has no visit store.
  const visitStore = document == null ? undefined : viewState
  const currentLocale = locale ?? defaultContentLocale
  /** Claims an in-visit action before its first await (see `beginActionRestore`). */
  const claimAction = (
    role: 'action:status' | 'action:unpublish' | 'action:schedule' | 'action:copy-locale'
  ) =>
    beginActionRestore(visitStore, {
      role,
      fallbackRole: role === 'action:copy-locale' ? 'action:locale' : null,
      fromLocale: currentLocale,
    })

  const reload = async () => {
    // Invalidation is load-bearing after the first save: the refreshed loader
    // supplies the mapped document id/version, flips FormRenderer to edit mode,
    // and unlocks fields that require a saved document.
    await router.invalidate()
  }

  const toast = (title: string, description: string, intent: 'success' | 'warning' | 'danger') => {
    toastManager.add({
      title,
      description,
      data: { intent, iconType: intent, icon: true, close: true },
    })
  }

  const notifyScheduleSuspended = () => {
    if (scheduledPublication?.state !== 'armed') return
    toast(
      t('scheduledPublication.toast.suspendedTitle'),
      t('scheduledPublication.toast.suspendedDescription'),
      'warning'
    )
  }

  const notifyCommittedHookFailure = () => {
    toast(
      t('collections.save.hookFailedToast'),
      t('collections.save.hookFailedDescription'),
      'warning'
    )
  }

  const handleSubmit = async ({ data }: { data: Record<string, any> }) => {
    // Claimed before the first await: this save attempt's restoration
    // receipt, which a late callback from an older attempt cannot touch.
    const saveAttempt = claimSaveAttempt(document == null ? undefined : viewState)
    try {
      mutation.assertWritable()
      const result = await updateSingleton({
        data: {
          singleton: path,
          data,
          locale: locale ?? defaultContentLocale,
          ...(document == null
            ? { expectedState: 'empty' as const }
            : { expectedRevision: mutation.expectedRevision() }),
        },
      })
      mutation.adopt(result)
      saveAttempt.expectRefresh(result)
      if (document != null) notifyScheduleSuspended()
      if (hasCommittedDocumentHookFailure(result)) {
        // Same inline warning, and the same focus on it after the refresh,
        // as a thrown committed-hook error.
        saveAttempt.markSaveWarning()
        mutation.reportCommitted(result)
        notifyCommittedHookFailure()
      } else {
        toast(
          t('singletons.edit.updateTitle', { label }),
          t('singletons.edit.updatedDescription', { label: label.toLowerCase() }),
          'success'
        )
      }
      await reload()
    } catch (err) {
      const handled = mutation.report(err)
      if (handled === 'blocked') throw err
      if (handled === 'committed') {
        // The warning decision belongs to this save attempt, before reload.
        saveAttempt.markSaveWarning()
        const committed = getDocumentHookCommittedDetails(err)
        if (committed) saveAttempt.expectRefresh(committed)
        notifyCommittedHookFailure()
        await reload()
        return
      }
      const description = getDocumentRepairRequiredDetails(err)
        ? t('forms.storedContentRequiresRepair')
        : t('singletons.edit.updateFailedDescription', {
            label: label.toLowerCase(),
          })
      toast(t('singletons.edit.updateTitle', { label }), description, 'danger')

      // FormRenderer commits its clean baseline only when this promise
      // resolves. Rethrow so a failed singleton save leaves the editor dirty
      // and its navigation guard active.
      throw err
    }
  }

  const handleStatusChange = async (status: string) => {
    const action = claimAction('action:status')
    try {
      mutation.assertWritable()
      const result = await changeSingletonStatus({
        data: { expectedRevision: mutation.expectedRevision(), singleton: path, status },
      })
      mutation.adopt(result)
      toast(
        t('collections.edit.statusUpdateTitle', { label }),
        t('collections.edit.statusChangedDescription', { status }),
        'success'
      )
      action.record({ expectedRevision: result.revision })
      await reload()
    } catch (err) {
      const handled = mutation.report(err)
      if (handled === 'blocked') throw err
      if (handled === 'committed') {
        notifyCommittedHookFailure()
        await reload()
        return
      }
      toast(
        t('collections.edit.statusUpdateTitle', { label }),
        t('collections.edit.statusChangeFailedDescription', {
          message: t('documentConcurrency.failed'),
        }),
        'danger'
      )
      throw err
    }
  }

  const handleUnpublish = async () => {
    const action = claimAction('action:unpublish')
    try {
      mutation.assertWritable()
      const result = await unpublishSingleton({
        data: { expectedRevision: mutation.expectedRevision(), singleton: path },
      })
      mutation.adopt(result)
      toast(
        t('collections.edit.unpublishTitle', { label }),
        t('collections.edit.unpublishedDescription'),
        'success'
      )
      action.record({ expectedRevision: result.revision })
      await reload()
    } catch (err) {
      const handled = mutation.report(err)
      if (handled === 'blocked') throw err
      if (handled === 'committed') {
        notifyCommittedHookFailure()
        await reload()
        return
      }
      toast(
        t('collections.edit.unpublishTitle', { label }),
        t('collections.edit.unpublishFailedDescription', {
          message: t('documentConcurrency.failed'),
        }),
        'danger'
      )
      throw err
    }
  }

  const handleCopyToLocale = async ({
    targetLocale,
    overwrite,
  }: {
    targetLocale: string
    overwrite: boolean
  }) => {
    const action = claimAction('action:copy-locale')
    try {
      mutation.assertWritable()
      const result = await copySingletonToLocale({
        data: {
          expectedRevision: mutation.expectedRevision(),
          singleton: path,
          sourceLocale: locale ?? defaultContentLocale,
          targetLocale,
          overwrite,
        },
      })
      mutation.adopt(result)
      const sourceLocale = locale ?? defaultContentLocale
      const sourceLabel =
        contentLocales.find((entry) => entry.code === sourceLocale)?.label ?? sourceLocale
      const targetLabel =
        contentLocales.find((entry) => entry.code === targetLocale)?.label ?? targetLocale
      if (hasCommittedDocumentHookFailure(result)) {
        mutation.reportCommitted(result)
        notifyCommittedHookFailure()
      } else {
        toast(
          t('collections.edit.copyToLocaleTitle', { label }),
          t('collections.edit.copiedSuccessMessage', {
            source: sourceLabel,
            target: targetLabel,
          }),
          'success'
        )
      }
      notifyScheduleSuspended()
      action.record({ toLocale: targetLocale, expectedRevision: result.revision })
      navigate({
        to: getAdminRoutePath('singletons', '$singleton'),
        params: { singleton: path },
        search: { locale: targetLocale },
        resetScroll: false,
      })
    } catch (err) {
      const handled = mutation.report(err)
      if (handled === 'blocked') throw err
      if (handled === 'committed') {
        notifyCommittedHookFailure()
        await reload()
        return
      }
      toast(
        t('collections.edit.copyToLocaleTitle', { label }),
        t('collections.edit.copyFailedDescription', { message: describeMutationFailure(err, t) }),
        'danger'
      )
      throw err
    }
  }

  const handleSchedulePublication = async ({ publishAt }: { publishAt: string }) => {
    const action = claimAction('action:schedule')
    try {
      mutation.assertWritable()
      const result = await scheduleSingletonPublish({
        data: {
          expectedRevision: mutation.expectedRevision(),
          singleton: path,
          publishAt,
          expectedVersionId: String(document?.versionId),
        },
      })
      mutation.adopt(result)
      toast(
        t('scheduledPublication.toast.scheduledTitle'),
        t('scheduledPublication.toast.scheduledDescription'),
        'success'
      )
      action.record({ expectedRevision: result.revision })
      await reload()
    } catch (err) {
      const handled = mutation.report(err)
      if (handled === 'blocked') throw err
      if (handled === 'committed') {
        notifyCommittedHookFailure()
        await reload()
        return
      }
      toast(t('scheduledPublication.toast.failedTitle'), t('documentConcurrency.failed'), 'danger')
      throw err
    }
  }

  const handleConfirmScheduledPublication = async () => {
    const action = claimAction('action:schedule')
    try {
      mutation.assertWritable()
      const result = await confirmSingletonScheduledPublish({
        data: {
          expectedRevision: mutation.expectedRevision(),
          singleton: path,
          expectedVersionId: String(document?.versionId),
        },
      })
      mutation.adopt(result)
      toast(
        t('scheduledPublication.toast.confirmedTitle'),
        t('scheduledPublication.toast.confirmedDescription'),
        'success'
      )
      action.record({ expectedRevision: result.revision })
      await reload()
    } catch (err) {
      const handled = mutation.report(err)
      if (handled === 'blocked') throw err
      if (handled === 'committed') {
        notifyCommittedHookFailure()
        await reload()
        return
      }
      toast(t('scheduledPublication.toast.failedTitle'), t('documentConcurrency.failed'), 'danger')
      throw err
    }
  }

  const handleCancelScheduledPublication = async () => {
    const action = claimAction('action:schedule')
    try {
      mutation.assertWritable()
      const result = await cancelSingletonScheduledPublish({
        data: { expectedRevision: mutation.expectedRevision(), singleton: path },
      })
      mutation.adopt({ ...result, documentId: String(document?.id) })
      toast(
        t('scheduledPublication.toast.cancelledTitle'),
        t('scheduledPublication.toast.cancelledDescription'),
        'success'
      )
      action.record({ expectedRevision: result.revision })
      await reload()
    } catch (err) {
      const handled = mutation.report(err)
      if (handled === 'blocked') throw err
      if (handled === 'committed') {
        notifyCommittedHookFailure()
        await reload()
        return
      }
      toast(t('scheduledPublication.toast.failedTitle'), t('documentConcurrency.failed'), 'danger')
      throw err
    }
  }

  return (
    <Section>
      <Container>
        <FormRenderer
          // The empty singleton is a create form; the first saved document starts an edit
          // form that must not inherit anything recorded during creation.
          viewState={visitStore}
          mutationIssue={mutation.issue}
          mutationsBlocked={mutation.blocked}
          observedRevision={mutation.revision}
          onMutationError={mutation.report}
          mode={document == null ? 'create' : 'edit'}
          fields={fields}
          onSubmit={handleSubmit}
          initialData={document ?? (initialData ? { fields: initialData } : undefined)}
          adminConfig={adminConfig}
          heading={label}
          showPath={false}
          initialLocale={locale}
          defaultLocale={defaultContentLocale}
          effectiveContentLocale={currentLocale}
          onLocaleChange={
            document == null
              ? undefined
              : (nextLocale) => {
                  beginActionRestore(visitStore, {
                    role: 'action:locale',
                    fromLocale: currentLocale,
                  }).record({ toLocale: nextLocale })
                  navigate({
                    to: getAdminRoutePath('singletons', '$singleton'),
                    params: { singleton: path },
                    search: { locale: nextLocale },
                    resetScroll: false,
                  })
                }
          }
          useNavigationGuard={useTanStackNavigationGuard}
          headerSlot={
            document == null ? undefined : (
              <SingletonViewMenu
                singleton={path}
                activeView="edit"
                locale={locale}
                contentLocales={contentLocales}
                defaultContentLocale={defaultContentLocale}
                adminConfig={adminConfig}
                doc={document}
              />
            )
          }
          onStatusChange={document == null ? undefined : handleStatusChange}
          onUnpublish={document != null && publishedVersion ? handleUnpublish : undefined}
          scheduledPublication={document == null ? null : scheduledPublication}
          onSchedulePublication={canArmSchedule ? handleSchedulePublication : undefined}
          onConfirmScheduledPublication={
            canArmSchedule && scheduledPublication?.state === 'needs_reconfirm'
              ? handleConfirmScheduledPublication
              : undefined
          }
          onCancelScheduledPublication={
            document != null && scheduledPublication != null
              ? handleCancelScheduledPublication
              : undefined
          }
          onCopyToLocale={document == null ? undefined : handleCopyToLocale}
          contentLocales={document == null ? undefined : contentLocales}
          publishedVersion={document == null ? null : publishedVersion}
          restoreWarnings={restoreWarnings}
          unavailableBlocks={unavailableBlocks}
          nextStatus={document == null ? undefined : nextStatus}
          workflowStatuses={document == null ? undefined : workflowStatuses}
          onCancel={() => navigate({ to: getAdminRoutePath() })}
          collectionPath={path}
        />
      </Container>
    </Section>
  )
}
