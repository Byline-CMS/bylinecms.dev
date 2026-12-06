/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { useEffect, useId, useMemo, useRef } from 'react'

import { useFormAssistantUiState, useFormContext } from '@byline/admin/react'
import type { FormAssistantPanelProps } from '@byline/core'
import { useTranslation } from '@byline/i18n/react'
import { Button, CloseIcon, IconButton, StopIcon, TextArea } from '@byline/ui/react'

import { type AiAssistMode, type AiAssistPreset, aiAssistPresetInstruction } from '../assist/types'
import { AI_TRANSLATION_NAMESPACE } from '../i18n/index'
import { Changes } from './changes'
import { Progress } from './progress'
import { useAiAssistant, useAiAssistantSnapshot } from './provider'
import { buildScopeTree, type ScopePreset, targetsForPreset } from './scope'
import { ScopeTree } from './scope-tree'
import { Settings } from './settings'
import type { AiAssistantSession } from './session'

import './assistant.css'

/** The English name of a content locale, for the instruction sent to the model. */
function localeName(code: string): string {
  try {
    return new Intl.DisplayNames(['en'], { type: 'language' }).of(code) ?? code
  } catch {
    return code
  }
}

const SCOPE_PRESETS: ScopePreset[] = ['field', 'document', 'empty', 'localized']
const MODES: AiAssistMode[] = ['create', 'modify']

/**
 * The assistant's panel for one form. It renders nothing while closed, and
 * nothing at all until discovery has said the viewer may use the assistant.
 */
export function AiAssistantPanel(_props: FormAssistantPanelProps) {
  const assistant = useAiAssistant()
  const ui = useFormAssistantUiState()
  const snapshot = useAiAssistantSnapshot(assistant?.session ?? null)
  if (!assistant?.session || snapshot.discovery?.enabled !== true || !ui.open) return null
  return <OpenPanel session={assistant.session} />
}

function OpenPanel({ session }: { session: AiAssistantSession }) {
  // Present by construction: the caller rendered this inside the provider.
  const assistant = useAiAssistant() as NonNullable<ReturnType<typeof useAiAssistant>>
  const {
    selection,
    select,
    beginChoice,
    choicePending,
    targets,
    refreshTargets,
    settleTargets,
    panelId,
    openerId,
    focusToken,
    props,
  } = assistant
  const ui = useFormAssistantUiState()
  const form = useFormContext()
  const snapshot = useAiAssistantSnapshot(session)
  const { t } = useTranslation(AI_TRANSLATION_NAMESPACE)
  const { running } = snapshot

  const titleId = useId()
  const scopeId = useId()
  const modeId = useId()
  const presetsId = useId()
  const instructionId = useId()
  const summaryHintId = useId()
  const progressId = useId()
  const changesId = useId()
  const treeId = useId()
  const instructionRef = useRef<HTMLTextAreaElement | null>(null)

  // The target list follows the form: when the panel opens, when the form
  // first becomes dirty, and when a run or a revert has written to it.
  // Pointer and focus entry cover edits made while the panel sat open.
  const changeCount = snapshot.changes.length
  // biome-ignore lint/correctness/useExhaustiveDependencies: a finished run or a revert changes what the fields hold
  useEffect(() => {
    refreshTargets()
  }, [refreshTargets, running, changeCount])
  const { subscribeMeta } = form
  useEffect(() => subscribeMeta(() => void refreshTargets()), [subscribeMeta, refreshTargets])

  // Opened by hand: the instruction box takes focus. A remount after a save
  // starts a new provider whose token is zero, so focus stays where it was.
  useEffect(() => {
    if (focusToken > 0) instructionRef.current?.focus()
  }, [focusToken])

  const tree = useMemo(() => buildScopeTree(targets), [targets])
  const selectedPaths = useMemo(() => {
    const chosen = new Set(selection.paths)
    return targets.filter((target) => chosen.has(target.path)).map((target) => target.path)
  }, [targets, selection.paths])
  const selected = useMemo(() => new Set(selectedPaths), [selectedPaths])

  const hasField =
    selection.fieldPath != null && targets.some((target) => target.path === selection.fieldPath)
  const only =
    selectedPaths.length === 1 ? targets.find((x) => x.path === selectedPaths[0]) : undefined
  const summaryTarget =
    only && (only.fieldType === 'text' || only.fieldType === 'textArea') ? only : undefined

  const close = () => {
    ui.setOpen(false)
    document.getElementById(openerId)?.focus()
  }

  /**
   * Which fields a quick selection covers depends on what they hold now. The
   * form is settled first, so typing still held by a field, and any field
   * hook it starts, is counted. Returns `null` when the editor made another
   * choice while this one waited.
   */
  const settled = async (): Promise<ReturnType<typeof refreshTargets> | null> => {
    const current = beginChoice()
    const live = await settleTargets()
    return current() ? live : null
  }

  const choosePreset = async (scope: ScopePreset) => {
    const live = await settled()
    if (!live) return
    select({ scope, paths: targetsForPreset(live, scope, selection.fieldPath ?? undefined) })
  }

  const toggle = (paths: string[], checked: boolean) => {
    const next = new Set(selectedPaths)
    for (const path of paths) {
      if (checked) next.add(path)
      else next.delete(path)
    }
    select({ scope: null, paths: [...next] })
  }

  const writeSummary = () => {
    if (!summaryTarget) return
    select({ mode: 'create', preset: 'summary' })
    ui.setDraft(aiAssistPresetInstruction('summary', { maxLength: summaryTarget.maxLength }))
    instructionRef.current?.focus()
  }

  const translate = async () => {
    // The mode and the instruction are set at the click. Only the field
    // selection waits for the form, so an instruction typed while it waits
    // is not replaced when it arrives.
    select({ mode: 'modify', preset: 'translate' })
    ui.setDraft(aiAssistPresetInstruction('translate', { localeLabel: localeName(props.locale) }))
    instructionRef.current?.focus()
    const live = await settled()
    if (!live) return
    select({ scope: 'localized', paths: targetsForPreset(live, 'localized') })
  }

  // A shortcut is sent with the request only while the selection still fits it.
  const preset: AiAssistPreset | undefined =
    selection.preset === 'summary'
      ? summaryTarget && selection.mode === 'create'
        ? 'summary'
        : undefined
      : selection.preset === 'translate' && selection.mode === 'modify'
        ? 'translate'
        : undefined

  // While a selection is still settling, the fields on show are the old
  // ones. Nothing runs, by button or by keyboard, until it has arrived.
  const canRun =
    !running && !choicePending && selectedPaths.length > 0 && ui.draft.trim().length >= 3
  const run = () => {
    if (!canRun) return
    void session.run({
      mode: selection.mode,
      ...(preset ? { preset } : {}),
      // What is in the box is what is sent.
      instruction: ui.draft,
      targets: selectedPaths,
    })
  }

  const translateEmpty =
    selection.preset === 'translate' &&
    selection.scope === 'localized' &&
    selectedPaths.length === 0

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: Escape closes the panel from any control inside it
    <aside
      id={panelId}
      className="byline-ai-assistant"
      aria-labelledby={titleId}
      data-ai-assistant-panel={props.collectionPath}
      onPointerEnter={() => void refreshTargets()}
      onFocusCapture={() => void refreshTargets()}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.defaultPrevented) close()
      }}
    >
      <header className="byline-ai-assistant__header">
        <h2 id={titleId} className="byline-ai-assistant__title">
          {t('assistant.title')}
        </h2>
        <Settings session={session} snapshot={snapshot} />
        <IconButton
          size="xs"
          variant="text"
          intent="noeffect"
          aria-label={t('assistant.close')}
          data-ai-assistant-close
          onClick={close}
        >
          <CloseIcon width="16px" height="16px" />
        </IconButton>
      </header>

      <div className="byline-ai-assistant__body">
        <section className="byline-ai-assistant__section" aria-labelledby={scopeId}>
          <div className="byline-ai-assistant__section-head">
            <h3 id={scopeId} className="byline-ai-assistant__heading">
              {t('assistant.scope.heading')}
            </h3>
            <span className="byline-ai-assistant__count">
              {t('assistant.scope.selected', { count: selectedPaths.length })}
            </span>
          </div>
          {targets.length === 0 ? (
            <p className="byline-ai-assistant__note">{t('assistant.scope.none')}</p>
          ) : (
            <>
              <div className="byline-ai-assistant__chips">
                {SCOPE_PRESETS.filter((scope) => scope !== 'field' || hasField).map((scope) => (
                  <button
                    key={scope}
                    type="button"
                    className="byline-ai-assistant__chip"
                    aria-pressed={selection.scope === scope}
                    disabled={running}
                    data-ai-assistant-scope={scope}
                    onClick={() => void choosePreset(scope)}
                  >
                    {t(`assistant.scope.${scope}`)}
                  </button>
                ))}
              </div>
              <ScopeTree
                nodes={tree}
                selected={selected}
                disabled={running}
                idPrefix={treeId}
                onToggle={toggle}
              />
            </>
          )}
        </section>

        <section className="byline-ai-assistant__section">
          <h3 id={modeId} className="byline-ai-assistant__heading">
            {t('assistant.mode.heading')}
          </h3>
          <div className="byline-ai-assistant__modes" role="radiogroup" aria-labelledby={modeId}>
            {MODES.map((mode) => (
              <label key={mode} className="byline-ai-assistant__mode">
                <input
                  type="radio"
                  name={modeId}
                  value={mode}
                  checked={selection.mode === mode}
                  disabled={running}
                  // Choosing a mode by hand ends a shortcut, which chose its own.
                  onChange={() => select({ mode, preset: null })}
                />
                <span>{t(`assistant.mode.${mode}`)}</span>
              </label>
            ))}
          </div>
          <p className="byline-ai-assistant__note">{t(`assistant.mode.${selection.mode}Help`)}</p>
        </section>

        <section className="byline-ai-assistant__section" aria-labelledby={presetsId}>
          <h3 id={presetsId} className="byline-ai-assistant__heading">
            {t('assistant.presets.heading')}
          </h3>
          <div className="byline-ai-assistant__actions">
            <Button
              size="xs"
              variant="outlined"
              intent="noeffect"
              disabled={running || !summaryTarget}
              aria-describedby={summaryTarget ? undefined : summaryHintId}
              data-ai-assistant-preset="summary"
              onClick={writeSummary}
            >
              {t('assistant.presets.summary')}
            </Button>
            <Button
              size="xs"
              variant="outlined"
              intent="noeffect"
              disabled={running}
              data-ai-assistant-preset="translate"
              onClick={() => void translate()}
            >
              {t('assistant.presets.translate')}
            </Button>
          </div>
          {!summaryTarget && (
            <p id={summaryHintId} className="byline-ai-assistant__note">
              {t('assistant.presets.summaryHint')}
            </p>
          )}
          {translateEmpty && (
            <p
              className="byline-ai-assistant__note"
              role="status"
              data-ai-assistant-translate-empty
            >
              {t('assistant.presets.translateEmpty')}
            </p>
          )}
        </section>

        <section className="byline-ai-assistant__section">
          <TextArea
            ref={instructionRef}
            id={instructionId}
            name="ai-assistant-instruction"
            label={t('assistant.instruction.label')}
            rows={4}
            placeHolder={t('assistant.instruction.placeholder')}
            helpText={t('assistant.instruction.hint')}
            value={ui.draft}
            onChange={(event) => ui.setDraft(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                event.preventDefault()
                run()
              }
            }}
          />
          <div className="byline-ai-assistant__actions byline-ai-assistant__actions--run">
            <Button size="sm" disabled={!canRun} data-ai-assistant-run onClick={run}>
              {t('assistant.run')}
            </Button>
            <Button
              size="sm"
              variant="outlined"
              intent="noeffect"
              disabled={!running}
              data-ai-assistant-stop
              onClick={() => session.stop()}
            >
              <StopIcon width="14px" height="14px" />
              {t('assistant.stop')}
            </Button>
          </div>
        </section>

        <Progress snapshot={snapshot} headingId={progressId} />

        <Changes
          session={session}
          changes={snapshot.changes}
          confirming={selection.confirming}
          setConfirming={(confirming) => select({ confirming })}
          running={running}
          headingId={changesId}
        />
      </div>

      <footer className="byline-ai-assistant__footer">
        <p>{t('assistant.help')}</p>
        <p>{t('assistant.disclaimer')}</p>
      </footer>
    </aside>
  )
}
