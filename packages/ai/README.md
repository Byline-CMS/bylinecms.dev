# @byline/ai

The AI assistant for [Byline CMS](https://github.com/Byline-CMS/bylinecms.dev):
a panel that opens beside a document form in Byline's admin interface and
writes generated text into the fields an editor selects.

This package is part of Byline CMS — a developer-friendly, open-source
headless CMS with versioning, editorial workflow, and content translation as
first-class concerns.

## What it provides

- **The assistant panel** — `createAiAssistant({ transport })` returns the
  registration for `AdminConfig.assistant`: the panel, the button that opens
  it, and a button beside each `text`, `textArea` and `richText` field.
- **Two modes** — Create writes new content; Modify rewrites existing content.
  On rich text, Modify edits text nodes in place and never changes structure.
- **Apply and revert** — results go into the form as unsaved edits. The panel
  lists every change and can revert each one or all of them.
- **Three providers** — Anthropic, OpenAI and Google (Gemini), limited to a
  model list the server declares.
- **An ability** — `ai.use` decides who sees the assistant. No role holds it
  by default.

## Entry points

The root entry is browser-safe. The code that calls a provider lives behind a
separate server entry.

| Entry | Use from | Surface |
|---|---|---|
| `@byline/ai` | Browser and server | Request, event and transport types (`AiAssistRequest`, `AiAssistEvent`, `AiAssistTransport`, …), `listAiAssistTargets`, `aiAssistRequestSchema`, `registerAiAbilities`, `AI_ABILITIES`, provider and model helpers (`PROVIDERS`, `PROVIDER_MODELS`, `DEFAULT_MODELS`, `isProvider`) |
| `@byline/ai/assistant` | Browser | `createAiAssistant` |
| `@byline/ai/i18n` | Browser and server | `aiTranslations`, `aiBundledLocales`, `AI_TRANSLATION_NAMESPACE` |
| `@byline/ai/server` | Server only | `runAiAssist`, `buildAiAssistContext`, `configureAiAssist`, `getAiAssistConfig`, `resolveAiAssistPolicy`, `resolveAiAssistModelChoice`, `requiredAiAssistDocumentOperation`, `AiAssistRefusal`, `getAiServerConfig` |

`@byline/ai/server` is for server code. It imports the Anthropic, OpenAI and
Google SDKs, so keep it out of browser bundles; nothing in the package stops a
browser build from importing it. A host adapter runs the assistant on the
server and gives the panel a transport to reach it. For TanStack Start that is
`aiAssistTransport` from
`@byline/host-tanstack-start/integrations/byline-ai-assistant`.

## Registration

```ts
// byline/admin.config.ts
import { createAiAssistant } from '@byline/ai/assistant'
import { aiAssistTransport } from '@byline/host-tanstack-start/integrations/byline-ai-assistant'

export const config: AdminConfig = {
  // …
  assistant: createAiAssistant({ transport: aiAssistTransport }),
}
```

```ts
// byline/server.config.ts, after initBylineCore() returns
import { registerAiAbilities } from '@byline/ai'

registerAiAbilities(core.abilities)
```

Merge `aiTranslations({ locales })` into your translation registry, and grant
`ai.use` to the roles that should have it.

## Configuration

Provider credentials are read from the server environment:

| Variable | Purpose | Default |
|---|---|---|
| `AI_DEFAULT_PROVIDER` | `openai` \| `google` \| `anthropic` | `openai` |
| `OPENAI_API_KEY` | OpenAI API key | — |
| `GOOGLE_API_KEY` | Google (Gemini) API key | — |
| `ANTHROPIC_API_KEY` | Anthropic API key | — |
| `ANTHROPIC_BASE_URL` | Optional endpoint, passed to the Anthropic client | The SDK default |
| `OPENAI_BASE_URL`, `GOOGLE_GEMINI_BASE_URL` | Optional endpoints, read from the environment by the OpenAI and Google SDKs | The SDK defaults |

With no further configuration the assistant offers the curated models of every
provider that has a key. The lists live in `src/config/ai-config.ts`
(`PROVIDER_MODELS` / `DEFAULT_MODELS`). Call `configureAiAssist()` from
`@byline/ai/server` to offer a list of your own. Run `pnpm list:models` to
discover the models a provider currently exposes.

## Upgrading from 6.x

Version 7 replaced the per-field AI plugins with the assistant. These exports
no longer exist: `@byline/ai/plugins/text` (`AiPluginText`),
`@byline/ai/plugins/lexical` (`AiPluginLexical`, `AiLexicalExtension`,
`TOGGLE_AI_DRAWER_COMMAND`), `AiPublicConfigProvider`, `useAiPublicConfig`,
`getAiPublicConfig`, `DEFAULT_AI_ENDPOINT`, `getDefaultModel`,
`INSTRUCTION_MODES`, the `ExecuteInstruction` types, and from the server entry
`executeInstruction`, `executeInstructionStreaming`, `generateStructured`,
`generateStructuredStreaming`, `patch` and `patchStreaming`. The
`BYLINE_AI_ENDPOINT` variable is no longer read. Remove the plugins from your
field and editor configuration and register the assistant as shown above.

## Documentation

The assistant guide is `docs/09-admin-ui/06-ai-assistant.md` in the main
repository: <https://github.com/Byline-CMS/bylinecms.dev>. It covers
registration, abilities, models, what a run reads and writes, reverting
changes, limits, and what a custom editor or field must provide.

## License

MPL-2.0
