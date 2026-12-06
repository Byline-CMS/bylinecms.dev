/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { useFormAssistantUiState } from '@byline/admin/react'
import type { FormAssistantFieldActionProps } from '@byline/core'
import { useTranslation } from '@byline/i18n/react'
import { AiIcon, IconButton, Tooltip } from '@byline/ui/react'

import { AI_TRANSLATION_NAMESPACE } from '../i18n/index'
import { useAiAssistant, useAiAssistantSnapshot } from './provider'

const fieldLabel = (field: FormAssistantFieldActionProps['field']) =>
  typeof field.label === 'string' && field.label.length > 0 ? field.label : field.name

/**
 * The button beside one field. It opens the panel with that field selected.
 * Renders nothing until discovery has said the viewer may use the assistant.
 */
export function AiAssistantFieldAction({ path, field }: FormAssistantFieldActionProps) {
  const assistant = useAiAssistant()
  const snapshot = useAiAssistantSnapshot(assistant?.session ?? null)
  const { t } = useTranslation(AI_TRANSLATION_NAMESPACE)
  if (!assistant || snapshot.discovery?.enabled !== true) return null
  const label = t('assistant.fieldAction', { field: fieldLabel(field) })
  return (
    <Tooltip text={label} side="left">
      <IconButton
        size="xs"
        variant="text"
        intent="noeffect"
        className="byline-ai-assistant__field-action"
        aria-label={label}
        aria-controls={assistant.panelId}
        data-ai-assistant-field={path}
        onClick={() => assistant.openPanel(path)}
      >
        <AiIcon width="16px" height="16px" />
      </IconButton>
    </Tooltip>
  )
}

/**
 * The button on the form's menu row. It opens and closes the panel. Renders
 * nothing until discovery has said the viewer may use the assistant.
 */
export function AiAssistantOpener() {
  const assistant = useAiAssistant()
  const snapshot = useAiAssistantSnapshot(assistant?.session ?? null)
  const { t } = useTranslation(AI_TRANSLATION_NAMESPACE)
  const ui = useFormAssistantUiState()
  if (!assistant || snapshot.discovery?.enabled !== true) return null
  const label = t(ui.open ? 'assistant.close' : 'assistant.open')
  return (
    <Tooltip text={label} side="bottom">
      <IconButton
        id={assistant.openerId}
        size="xs"
        variant={ui.open ? 'filled' : 'outlined'}
        className="byline-ai-assistant__opener"
        aria-label={label}
        aria-expanded={ui.open}
        aria-controls={assistant.panelId}
        onClick={() => {
          if (ui.open) ui.setOpen(false)
          else assistant.openPanel()
        }}
      >
        <AiIcon width="16px" height="16px" />
      </IconButton>
    </Tooltip>
  )
}
