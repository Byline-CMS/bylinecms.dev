/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { useEffect, useId, useRef, useState } from 'react'

import { useTranslation } from '@byline/i18n/react'
import { CloseIcon, IconButton, Select, SettingsSlidersIcon, Tooltip } from '@byline/ui/react'

import { AI_TRANSLATION_NAMESPACE } from '../i18n/index'
import type { AiAssistantSession, AiAssistantSnapshot } from './session'

const PROVIDER_NAMES: Record<string, string> = {
  anthropic: 'Anthropic',
  google: 'Google',
  openai: 'OpenAI',
}

/**
 * The provider and model a run uses, chosen from what the server allows.
 * Rendered only when there is a choice to make.
 */
export function Settings({
  session,
  snapshot,
}: {
  session: AiAssistantSession
  snapshot: AiAssistantSnapshot
}) {
  const { t } = useTranslation(AI_TRANSLATION_NAMESPACE)
  const [open, setOpen] = useState(false)
  const popoverId = useId()
  const providerId = useId()
  const modelId = useId()
  const buttonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      // Escape closes this first; the panel stays open.
      event.stopPropagation()
      setOpen(false)
      buttonRef.current?.focus()
    }
    document.addEventListener('keydown', onKeyDown, true)
    return () => document.removeEventListener('keydown', onKeyDown, true)
  }, [open])

  const models = snapshot.discovery?.models ?? []
  if (models.length < 2) return null

  const current = snapshot.model ?? snapshot.discovery?.defaultModel ?? models[0] ?? null
  const providers = [...new Set(models.map((option) => option.provider))]
  const provider = current?.provider ?? providers[0]
  const ofProvider = models.filter((option) => option.provider === provider)

  return (
    <div className="byline-ai-assistant__settings">
      <Tooltip text={t('assistant.settings.label')} side="bottom">
        <IconButton
          ref={buttonRef}
          size="xs"
          variant="text"
          intent="noeffect"
          aria-label={t('assistant.settings.label')}
          aria-expanded={open}
          aria-controls={popoverId}
          onClick={() => setOpen(!open)}
        >
          <SettingsSlidersIcon width="16px" height="16px" />
        </IconButton>
      </Tooltip>
      {open && (
        <div
          id={popoverId}
          className="byline-ai-assistant__popover"
          role="group"
          aria-label={t('assistant.settings.label')}
        >
          <div className="byline-ai-assistant__popover-head">
            <span className="byline-ai-assistant__popover-title">
              {t('assistant.settings.label')}
            </span>
            <IconButton
              size="xs"
              variant="text"
              intent="noeffect"
              aria-label={t('assistant.settings.close')}
              data-ai-assistant-settings-close
              onClick={() => {
                setOpen(false)
                buttonRef.current?.focus()
              }}
            >
              <CloseIcon width="12px" height="12px" />
            </IconButton>
          </div>
          <label htmlFor={providerId} className="byline-ai-assistant__field-label">
            {t('assistant.settings.provider')}
          </label>
          <Select<string>
            id={providerId}
            size="sm"
            variant="outlined"
            intent="noeffect"
            position="popper"
            ariaLabel={t('assistant.settings.provider')}
            disabled={snapshot.running || providers.length < 2}
            value={provider}
            items={providers.map((key) => ({ value: key, label: PROVIDER_NAMES[key] ?? key }))}
            onValueChange={(value) => {
              const first = models.find((option) => option.provider === value)
              if (first) session.setModel({ provider: first.provider, model: first.model })
            }}
          />
          <label htmlFor={modelId} className="byline-ai-assistant__field-label">
            {t('assistant.settings.model')}
          </label>
          <Select<string>
            id={modelId}
            size="sm"
            variant="outlined"
            intent="noeffect"
            position="popper"
            ariaLabel={t('assistant.settings.model')}
            disabled={snapshot.running}
            value={current?.model}
            items={ofProvider.map((option) => ({ value: option.model, label: option.label }))}
            onValueChange={(value) => {
              const next = ofProvider.find((option) => option.model === value)
              if (next) session.setModel({ provider: next.provider, model: next.model })
            }}
          />
        </div>
      )}
    </div>
  )
}
