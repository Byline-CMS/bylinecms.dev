/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { useTranslation } from '@byline/i18n/react'

import en from '../i18n/en.json' with { type: 'json' }
import { AI_TRANSLATION_NAMESPACE } from '../i18n/index'
import { AI_ASSISTANT_REQUEST_FAILED, type AiAssistantSnapshot, type FieldRunRow } from './session'

/** Row codes with their own sentence in the translation bundle. */
const hasCodeText = (code: string): boolean => `assistant.code.${code}` in en

/**
 * The sentence shown under a row that was skipped or failed. A known code is
 * translated. Text that came from a field hook or an editor is shown beside
 * it, because only that text says what the field objected to.
 */
function rowReason(
  row: FieldRunRow,
  t: (key: string, values?: Record<string, string | number>) => string
): string | null {
  if (row.code == null) return row.message ?? null
  if (row.code === 'not-writable' && row.message === 'markdown-source-view') {
    return t('assistant.code.markdown-source-view')
  }
  if (!hasCodeText(row.code)) return row.message ?? row.code
  const text = t(`assistant.code.${row.code}`)
  return row.code === 'blocked' && row.message ? `${text} ${row.message}` : text
}

/**
 * Progress of the current or last run: the rolling preview of what is being
 * written, then one line per field with its outcome.
 */
export function Progress({
  snapshot,
  headingId,
}: {
  snapshot: AiAssistantSnapshot
  headingId: string
}) {
  const { t } = useTranslation(AI_TRANSLATION_NAMESPACE)
  const { rows, preview, previewPath, notices, error, running } = snapshot
  if (rows.length === 0 && !error && !running) return null

  const finished = rows.filter((row) => row.status !== 'queued' && row.status !== 'running').length
  const previewLabel = rows.find((row) => row.path === previewPath)?.label

  return (
    <section className="byline-ai-assistant__section" aria-labelledby={headingId}>
      <h3 id={headingId} className="byline-ai-assistant__heading">
        {t('assistant.progress.heading')}
      </h3>
      {error != null && (
        <p className="byline-ai-assistant__error" role="alert">
          {t('assistant.error.request')}
          {error !== AI_ASSISTANT_REQUEST_FAILED ? ` ${error}` : ''}
        </p>
      )}
      {notices.map((notice) => (
        <p key={notice} className="byline-ai-assistant__note">
          {t(`assistant.notice.${notice}`)}
        </p>
      ))}
      {running && preview.length > 0 && (
        // Decorative for assistive technology: the checklist announces outcomes.
        <div className="byline-ai-assistant__preview" aria-hidden="true">
          {previewLabel != null && (
            <span className="byline-ai-assistant__preview-label">
              {t('assistant.progress.preview', { field: previewLabel })}
            </span>
          )}
          <span className="byline-ai-assistant__preview-text">{preview}</span>
        </div>
      )}
      <div aria-live="polite">
        {rows.length > 0 && (
          <p className="byline-ai-assistant__summary">
            {t('assistant.progress.summary', { done: finished, total: rows.length })}
          </p>
        )}
        <ul className="byline-ai-assistant__rows">
          {rows.map((row) => {
            const reason =
              row.status === 'skipped' || row.status === 'failed' ? rowReason(row, t) : null
            return (
              <li
                key={row.path}
                className="byline-ai-assistant__row"
                data-status={row.status}
                data-ai-assistant-row={row.path}
              >
                <span className="byline-ai-assistant__row-label">{row.label}</span>
                <span className="byline-ai-assistant__row-status">
                  {t(`assistant.status.${row.status}`)}
                </span>
                {reason != null && (
                  <span className="byline-ai-assistant__row-reason">{reason}</span>
                )}
              </li>
            )
          })}
        </ul>
      </div>
    </section>
  )
}
