/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { useState } from 'react'

import { useTranslation } from '@byline/i18n/react'
import { Button } from '@byline/ui/react'

import { AI_TRANSLATION_NAMESPACE } from '../i18n/index'
import type { AiAssistantSession, ChangeRow } from './session'

interface ChangesProps {
  session: AiAssistantSession
  changes: ChangeRow[]
  /** Rows whose revert would discard edits made since, awaiting the editor's answer. */
  confirming: string[]
  setConfirming: (paths: string[]) => void
  running: boolean
  headingId: string
}

/**
 * What the assistant has written to the form since it was last saved, with a
 * way to put each field back. A field edited since asks before it discards
 * those edits.
 */
export function Changes({
  session,
  changes,
  confirming,
  setConfirming,
  running,
  headingId,
}: ChangesProps) {
  const { t } = useTranslation(AI_TRANSLATION_NAMESPACE)
  const [busy, setBusy] = useState(false)
  if (changes.length === 0) return null

  const live = (paths: string[]) => {
    const present = new Set(session.getSnapshot().changes.map((row) => row.path))
    return paths.filter((path) => present.has(path))
  }

  const revert = async (path: string, discardLaterEdits: boolean) => {
    setBusy(true)
    try {
      const outcome = await session.revert(
        path,
        discardLaterEdits ? { discardLaterEdits } : undefined
      )
      const rest = confirming.filter((other) => other !== path)
      setConfirming(live(outcome === 'needs-confirmation' ? [...rest, path] : rest))
    } finally {
      setBusy(false)
    }
  }

  const revertAll = async () => {
    setBusy(true)
    try {
      const outcome = await session.revertAll()
      setConfirming(live([...new Set([...confirming, ...outcome.needsConfirmation])]))
    } finally {
      setBusy(false)
    }
  }

  const disabled = busy || running

  return (
    <section className="byline-ai-assistant__section" aria-labelledby={headingId}>
      <div className="byline-ai-assistant__section-head">
        <h3 id={headingId} className="byline-ai-assistant__heading">
          {t('assistant.changes.heading')}
        </h3>
        {changes.length > 1 && (
          <Button
            size="xs"
            variant="text"
            intent="noeffect"
            disabled={disabled}
            data-ai-assistant-revert-all
            onClick={() => void revertAll()}
          >
            {t('assistant.changes.revertAll')}
          </Button>
        )}
      </div>
      <ul className="byline-ai-assistant__rows">
        {changes.map((row) => (
          <li
            key={row.path}
            className="byline-ai-assistant__change"
            data-ai-assistant-change={row.path}
          >
            <div className="byline-ai-assistant__change-line">
              <span className="byline-ai-assistant__row-label">{row.label}</span>
              {!confirming.includes(row.path) && (
                <Button
                  size="xs"
                  variant="outlined"
                  intent="noeffect"
                  disabled={disabled}
                  aria-label={t('assistant.changes.revertField', { field: row.label })}
                  onClick={() => void revert(row.path, false)}
                >
                  {t('assistant.changes.revert')}
                </Button>
              )}
            </div>
            {confirming.includes(row.path) && (
              <div className="byline-ai-assistant__confirm" role="group" data-ai-assistant-confirm>
                <p>{t('assistant.changes.confirm')}</p>
                <div className="byline-ai-assistant__actions">
                  <Button
                    size="xs"
                    variant="filled"
                    intent="danger"
                    disabled={disabled}
                    onClick={() => void revert(row.path, true)}
                  >
                    {t('assistant.changes.confirmRevert')}
                  </Button>
                  <Button
                    size="xs"
                    variant="outlined"
                    intent="noeffect"
                    disabled={disabled}
                    onClick={() => setConfirming(confirming.filter((path) => path !== row.path))}
                  >
                    {t('assistant.changes.keep')}
                  </Button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
      <p className="byline-ai-assistant__note">{t('assistant.changes.unsaved')}</p>
    </section>
  )
}
