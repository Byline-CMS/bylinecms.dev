---
title: "AI assistant"
path: "ai-assistant"
summary: "How to register the AI assistant, who may use it, which models it offers, what a run reads and writes, how applied changes are reverted, and what a custom editor or field must do to take part."
---

# AI assistant

Companions:
- [Admin UI](./index.md) — the building blocks of Byline's admin interface and how a host application wires them in.
- [Admin-config registration](./02-admin-config-registration.md) — how the admin configuration that registers the assistant reaches the browser.
- [Authentication and authorization](../07-auth-and-security/01-authn-authz.md) — abilities and roles, which decide who sees the assistant.
- [Rich Text](../04-collections/07-rich-text.md) — the Lexical editor whose content the assistant creates and modifies.
- [Admin translations](../08-internationalization/02-admin-translations.md) — how the assistant's interface strings join the translation registry.
- [Configuration API](../10-api-reference/01-configuration.md) — the `AdminConfig.assistant` property.

The AI assistant is a panel that opens beside a document form and writes generated text into the fields you choose. Read this document when you are adding the assistant to a host application, deciding who may use it and which models it offers, or working out what it will and will not change in a document.

## Overview

Four terms describe the assistant.

A **target** is a field the assistant may write to. Targets are `text`, `textArea` and `richText` fields, including those inside existing block and array items. A read-only field, a field beneath a read-only ancestor, and a field whose `condition` is currently false are not targets.

A **run** is one request: the fields you selected, a mode, an instruction and the form's current values. Each run stands alone. The assistant keeps no conversation between runs.

The **mode** is either Create or Modify. Create writes new content and replaces what each selected field holds. Modify rewrites the content each selected field already holds.

The **change list** is the record of every field the assistant has written since the form was opened or last saved. You revert changes from it.

Three rules anchor the behaviour:

- The assistant writes only to the fields you selected. Text inside the document cannot cause a write to any other field.
- The assistant never saves. Its results go into the form as unsaved edits, and only your own save persists them.
- In Modify mode the assistant never changes the structure of rich text. Headings, lists, links, embeds and formatting stay where they are; only text changes.

The assistant ships in the `@byline/ai` package. Byline's admin interface knows only that a form assistant may be registered; it has no dependency on `@byline/ai`.

---

## Quick reference

### 1. Register the assistant

**Edit:** `byline/admin.config.ts`

```ts
import { createAiAssistant } from '@byline/ai/assistant'
import { aiAssistTransport } from '@byline/host-tanstack-start/integrations/byline-ai-assistant'

export const config: AdminConfig = {
  // …
  assistant: createAiAssistant({ transport: aiAssistTransport }),
}
```

→ [Registration](#registration)

### 2. Add the interface strings

**Edit:** `byline/i18n.ts`

```ts
import { aiTranslations } from '@byline/ai/i18n'
import { mergeTranslations } from '@byline/i18n'
import { adminTranslations } from '@byline/i18n/admin'

translations: mergeTranslations(
  adminTranslations({ locales: adminLocales.map((l) => l.code) }),
  aiTranslations({ locales: adminLocales.map((l) => l.code) })
),
```

→ [Registration](#registration)

### 3. Register the ability

**Edit:** `byline/server.config.ts`, after `initBylineCore()` returns.

```ts
import { registerAiAbilities } from '@byline/ai'

registerAiAbilities(core.abilities)
```

→ [Who can use the assistant](#who-can-use-the-assistant)

### 4. Supply a provider key

**Edit:** `.env.local`

```sh
ANTHROPIC_API_KEY=...
# and, or instead: OPENAI_API_KEY, GOOGLE_API_KEY
```

→ [Models](#models)

### 5. Offer a fixed list of models

**Edit:** `byline/server.config.ts`

```ts
import { configureAiAssist } from '@byline/ai/server'

configureAiAssist({
  models: [{ provider: 'anthropic', model: '<model id>', label: '<name shown to editors>' }],
  defaultModel: { provider: 'anthropic', model: '<model id>' },
})
```

→ [Models](#models)

---

## Registration

The assistant has a browser half and a server half.

**The browser half** is one property on the admin configuration. `createAiAssistant({ transport })` returns the four slot components that Byline's document form renders: a provider that holds one assistant per form, the panel, the button that opens it on the form's menu row, and the button beside each target field. The `transport` is how the panel reaches the server. `aiAssistTransport` is the transport for a TanStack Start host; it calls two server functions that `@byline/host-tanstack-start` ships. Remove the `assistant` property to leave the assistant out; nothing else in the form changes.

The assistant's interface strings are a separate translation bundle in the `byline-ai` namespace. `aiTranslations({ locales })` returns it, and you merge it into the registry your application already builds in `byline/i18n.ts`. The bundle covers the same eight interface locales as Byline's admin bundle. The strings other than English are machine-drafted and have not been reviewed by native speakers.

**The server half** is the `ai.use` ability, at least one provider API key, and optionally a model list. The next two sections describe them.

A project created by `byline init` has the browser half, the translations and the ability registration in place. The assistant stays hidden until a provider key is present and the signed-in administrator holds `ai.use`.

If your host bundles with Vite and installs Byline from npm, pre-bundle the assistant's two browser entries so they share one copy of the admin's React contexts. The installer's `vite.config.ts` lists them in `optimizeDeps.include`:

```ts
optimizeDeps: {
  include: [
    // …
    '@byline/ai/assistant',
    '@byline/ai/i18n',
  ],
}
```

## Who can use the assistant

The server decides whether a signed-in administrator may use the assistant on a given form. Three conditions must hold:

1. The administrator holds the `ai.use` ability.
2. The administrator holds the document ability the form needs: `collections.<path>.create` for a new document, `collections.<path>.update` for an existing document, and `singletons.<path>.update` for a singleton.
3. At least one model is usable, which means its provider has an API key.

The form asks the server once when it opens. If any condition fails, the menu-row button and the field buttons do not render. The server applies the same three checks again to every run, so hiding the buttons is a convenience and not the control.

`registerAiAbilities(core.abilities)` adds `ai.use` to the ability registry, which makes it appear in the role editor under its own group. No role holds `ai.use` by default, and upgrading an installation grants it to no one. Super-administrators bypass ability checks, so they see the assistant as soon as a provider key is configured. Grant `ai.use` to each role that should have it.

## Models

The assistant calls one of three providers: Anthropic, OpenAI or Google. Each needs its API key in the server environment.

| Variable | Purpose |
|---|---|
| `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GOOGLE_API_KEY` | The provider's API key. A provider without a key offers no models. |
| `ANTHROPIC_BASE_URL`, `OPENAI_BASE_URL`, `GOOGLE_GEMINI_BASE_URL` | Optional. Set one when requests go through a proxy or a non-default endpoint. Byline passes `ANTHROPIC_BASE_URL` to the Anthropic client. The OpenAI and Google SDKs read their own variable from the environment. |
| `AI_DEFAULT_PROVIDER` | Optional. The provider whose default model is selected first. `openai` when unset. |

With no further configuration, the assistant offers the models Byline curates for each provider that has a key. `PROVIDER_MODELS` and `DEFAULT_MODELS` in `@byline/ai` hold that list.

To offer a list of your own, call `configureAiAssist()` once at server start-up:

| Option | Meaning |
|---|---|
| `models` | The models an editor may choose from, each `{ provider, model, label }`. A model whose provider has no key is dropped. |
| `defaultModel` | The model used when the editor has not chosen one. When it is not usable, the default model of `AI_DEFAULT_PROVIDER` is used, and then the first usable model. |

When more than one model is offered, the panel shows a settings control for choosing the provider and model. The browser remembers the last choice in `localStorage` and ignores it if the server no longer offers that model. The server checks the requested model against the allowed list on every run and refuses a model that is not on it.

## Using the assistant

Open the panel from the button on the form's menu row, or from the button beside a field. The field button opens the panel with that field selected. The form for a new document has no menu row, so there you open the panel from a field button. The panel is docked to the right edge of the window and is not modal: the form stays usable while it is open. On a window at least 64rem wide the form moves aside for the panel. On a narrower window the panel lies over the form.

A run needs three things:

- **Fields.** Tick the targets in the tree, or use a quick selection above it: this field, the whole document, empty fields, or translatable fields. The tree lists block and array items by their label and first line of text, and a selection follows an item when you reorder it. Nothing is selected the first time you open the panel from the menu row. Closing the panel keeps your selection, so reopening it shows the same fields ticked.
- **What to do.** Create or Modify.
- **An instruction**, at least three characters long. Ctrl+Enter or ⌘+Enter runs it.

Two shortcuts fill these in for you. You can change any of the three before running.

| Shortcut | Mode | Fields | Instruction |
|---|---|---|---|
| Write summary | Create | The one plain-text field you selected. | Asks for a summary of the document. The length limit is the field's `maxLength` when it has one, and 150 to 300 characters otherwise. |
| Translate document | Modify | Every localized target that has content. | Asks for a translation into the content locale you are editing. |

Translate document works on the content already in the locale you are editing. Use Copy to Locale first to bring the source content into that locale, then translate it. If no localized field has content, the panel says so.

While a run is in progress the panel shows a short preview of the text being written and one row per field with its status. Stop ends the run. Fields already written stay written and stay in the change list.

## What a run reads

The browser sends the form's current values, including edits you have not saved. Before it does, it asks every mounted field to hand over any edit it is still holding back, so a summary requested straight after typing in the body sees that typing.

The server does not trust the browser's description of the fields. It resolves the registered collection definition and checks every requested target against it and against the submitted values. One invalid target rejects the whole run.

The model receives:

- Your instruction.
- The current content of each target.
- The document as Markdown, as reference material. This is the same projection Byline uses for Markdown export, so it omits some field kinds. It includes rich text only when your server configuration supplies `fields.richText.toMarkdown`. When that is absent the panel says rich text was left out.

Document content is marked as data in the prompt, and the model is told not to follow instructions inside it. Because the server accepts a result only for a requested target, text in the document cannot direct a write elsewhere.

The server logs each run with the collection, the target paths, the mode, the shortcut, the provider, the model and the token counts. It does not log field content.

## What a run writes

| Field | Create | Modify |
|---|---|---|
| `text`, `textArea` | A new value from the instruction and the document. | A revision of the existing value. |
| `richText` | A new document of paragraphs, headings, quotes, rules, lists and links. | The existing document with its text edited in place. |

The server validates each value before returning it. A value longer than the field's `maxLength` is retried once with the overrun stated, and reported as a failure if it is still too long. Byline does not shorten a value to make it fit. Modify on an empty field is skipped, because there is nothing to modify.

### Rich text in Modify mode

The server collects every text node in the field, asks the model for exactly one replacement per node, and writes each replacement back to the node it came from. Nodes in the same paragraph are presented as one passage, so a translation can reorder words across a bold or linked span while each span keeps its formatting.

This reaches body text, the prose inside an admonition, and the caption of an inline image. It does not reach values that are properties of a node and not text nodes. An admonition's title, an inline image's alt text and a link's URL are left exactly as they are, in a translation too.

A rich-text result is all or nothing. If the model's reply does not account for every text node exactly once, the field fails and nothing in it changes. Other fields in the same run are unaffected.

### Rich text in Create mode

A field's editor may accept fewer structures than the generator produces. The compact editor described in [Fields](../04-collections/01-fields.md), for example, has no headings or lists. That restriction exists only in the admin configuration, so the server cannot see it. The browser therefore passes every created rich-text value through the field's editor before writing it. The Lexical editor adapts the value to the node types that field accepts. A field whose editor cannot do this is skipped with a reason.

## Applying and reverting changes

Results are written into the form as they arrive. A write goes through the same pipeline as a typed edit, so the field's `beforeValidate` and `beforeChange` hooks run, and a hook can transform or refuse the value.

The assistant does not overwrite work you did while it was running. A result is applied only if the field still holds the value that was sent, the field still exists, and it is still writable. Otherwise the field is listed as skipped with the reason: you edited it, its block was removed, it became read-only, or its rich-text editor was showing the Markdown source view. The assistant does not force an editor out of the source view.

Every applied write appears in the change list with a Revert control. Reverting writes back the value the field held before the assistant first changed it. If you edited the field after the assistant wrote to it, Revert asks before discarding those edits. Revert all reverts every row you have not edited since, and leaves each edited row in the list with the same question showing. Revert covers the target field only; it does not undo a write that one of the field's hooks made to another field.

The change list belongs to the form you have open.

| Event | Effect on the change list |
|---|---|
| A second run writes the same field | The row stays, and Revert still returns the field to its value before the first run. |
| You stop a run | Fields already written stay listed and can be reverted. |
| The save fails | Nothing changes. |
| The save succeeds | The list is cleared. Saved content is reverted through document history, not through the assistant. |
| You reload, or leave the document or the content locale | The list is cleared and any run in progress is discarded. |

## Limits

| Limit | Value |
|---|---|
| Target field types | `text`, `textArea`, `richText` |
| Instruction length | At least 3 characters |
| Document context sent to the model | 60,000 characters, then truncated with a marker. The panel reports the truncation. |
| Current content of one rich-text target in Create mode | 12,000 characters, then truncated with a marker |
| Rich-text Modify request size | 150 text nodes or 6,000 characters per request. A longer field is sent as several requests, split between paragraphs. |
| Largest single paragraph in Modify mode | 24,000 characters. A larger paragraph fails the field. |
| Requests in progress at once within a run | 3 |

All plain-text targets in a run are sent in one request. Each rich-text target is its own request, or several when the field is long.

## Custom editors and custom fields

The assistant works with a field through three small contracts. Byline's own widgets and the Lexical editor implement them. You implement them when you replace one.

**A replacement input.** A component in a field's `Field` slot receives assistant writes like any other change to the form store: its `value` prop updates. If the component holds an edit back before calling `onChange`, for example to debounce typing, register a control so the assistant can collect that edit before it reads the form and can be told when the field should not be written:

```tsx
import { useEffect } from 'react'
import { useFormContext } from '@byline/admin/react'

function MyInput({ path }: { path: string }) {
  const { registerFieldControl } = useFormContext()

  useEffect(
    () =>
      registerFieldControl(path, {
        // Emit any edit the input is still holding back.
        flush: () => commitPendingEdit(),
        // Decline writes for the moment, with a short reason code.
        writable: () => (inSourceView() ? { ok: false, reason: 'markdown-source-view' } : { ok: true }),
      }),
    [path, registerFieldControl]
  )
  // …
}
```

`registerFieldControl` returns the function that removes the registration.

**A replacement rich-text editor.** A component registered as `fields.richText.editor`, or as a field's `editor`, may carry an `adaptGeneratedValue` function. The assistant calls it for every rich-text value it creates, and it must work when the field's widget is not mounted, because a whole-document run includes fields on inactive tabs. It returns `{ status: 'ok', value }` with the value to store, or `{ status: 'refused', reason }`. An editor without the function is never treated as unrestricted: Create on its fields is skipped. The `RichTextField` component from `@byline/richtext-lexical` and every editor built with `lexicalEditor()` have the function. Modify needs no editor support.

**A different host.** `createAiAssistant()` accepts any object that implements `AiAssistTransport` from `@byline/ai`: a `discover()` call that reports whether the assistant is enabled and which models it offers, and a `run()` call that yields the run's events. The server side of a transport is `runAiAssist()` and the policy functions exported from `@byline/ai/server`.

## Not yet shipped

- Field types other than `text`, `textArea` and `richText` as targets.
- Adding, removing or reordering block and array items.
- Saving, publishing, or changing workflow status or locale visibility.
- Conversation memory between runs.
- Attached files or extracted file text as context.
- A record on the saved version that content was generated.
- Work across several documents.
- Schema-declared guidance for a field or collection, and host-registered shortcuts.
- Translating an admonition's title or an inline image's alt text.

## Code map

| Concern | Location |
|---|---|
| `createAiAssistant`, panel, field button, session | `packages/ai/src/assistant/` |
| Interface strings (`byline-ai` namespace) | `packages/ai/src/i18n/` |
| Request, event and transport types; target listing | `packages/ai/src/assist/types.ts`, `packages/ai/src/assist/targets.ts` |
| Run execution, limits and validation | `packages/ai/src/assist/execute.ts` |
| Rich-text text-node extraction and write-back | `packages/ai/src/assist/text-nodes.ts` |
| Model policy and the document-ability rule | `packages/ai/src/assist/policy.ts` |
| `configureAiAssist` | `packages/ai/src/assist/config.ts` |
| `ai.use` ability | `packages/ai/src/assist/abilities.ts` |
| Host server functions and `aiAssistTransport` | `packages/host-tanstack-start/src/server-fns/ai/`, `packages/host-tanstack-start/src/integrations/byline-ai-assistant.ts` |
| Form assistant slots and field controls | `packages/admin/src/forms/form-assistant.tsx`, `packages/admin/src/forms/form-context.tsx` |
| `FormAssistantRegistration`, `AdaptGeneratedValueFn` | `packages/core/src/@types/site-config.ts`, `packages/core/src/@types/field-types.ts` |
| Lexical generated-value adapter | `packages/richtext-lexical/src/adapt-generated-value.ts` |
| Reference registration | `apps/webapp/byline/admin.config.ts`, `apps/webapp/byline/i18n.ts`, `apps/webapp/byline/server.config.ts` |
