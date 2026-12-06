---
"@byline/ai": major
"@byline/host-tanstack-start": major
"@byline/admin": minor
"@byline/core": minor
"@byline/richtext-lexical": minor
"@byline/cli": minor
---

**The AI assistant replaces the per-field AI plugins.** One panel now works beside every document form. An editor opens it from the form's menu row or from the button beside a text, textarea or rich-text field, chooses the fields to work on, and runs an instruction in one of two modes: Create writes new content, and Modify rewrites the content each field already holds. Two shortcuts cover the common cases, writing a summary into a plain-text field and translating a locale's fields in place. Results are written into the form, not to the database: nothing is stored until the editor saves, and every change can be reverted one at a time or all together until then. Rich-text Modify changes text only and leaves the structure of the content, its links and its embedded nodes as they were. See the [AI assistant guide](https://github.com/Byline-CMS/bylinecms.dev/blob/main/docs/09-admin-ui/06-ai-assistant.md).

**Breaking: removed exports and widgets.** The per-field plugins and the instruction endpoint no longer exist, and there is no compatibility layer.

- `@byline/ai`: the `@byline/ai/plugins/text` and `@byline/ai/plugins/lexical` entries (`AiPluginText`, `AiPluginLexical`, `AiLexicalExtension`, `TOGGLE_AI_DRAWER_COMMAND`), `AiPublicConfigProvider`, `useAiPublicConfig`, `getAiPublicConfig`, `DEFAULT_AI_ENDPOINT`, `getDefaultModel`, `INSTRUCTION_MODES` and the `ExecuteInstruction` types.
- `@byline/ai/server`: `executeInstruction`, `executeInstructionStreaming`, `generateStructured`, `generateStructuredStreaming`, `patch` and `patchStreaming`.
- `@byline/host-tanstack-start`: the `executeAiInstruction` server function, and the `@byline/host-tanstack-start/integrations/byline-ai` entry with its `BylineAiAdminProvider`.
- The `BYLINE_AI_ENDPOINT` environment variable is no longer read.

**Upgrading an installation that used the plugins.**

1. Remove the AI plugins from your field admin configuration and from your rich-text editor's extensions, and remove any `BylineAiAdminProvider` wrapper.
2. Register the assistant on the admin configuration: `assistant: createAiAssistant({ transport: aiAssistTransport })`, with `createAiAssistant` from `@byline/ai/assistant` and `aiAssistTransport` from `@byline/host-tanstack-start/integrations/byline-ai-assistant`.
3. Merge the assistant's interface strings into your translation registry: `mergeTranslations(adminTranslations({ locales }), aiTranslations({ locales }))`, with `aiTranslations` from `@byline/ai/i18n`.
4. Register the ability on the server after `initBylineCore()` returns: `registerAiAbilities(core.abilities)`, from `@byline/ai`.
5. If your host bundles with Vite, replace `@byline/ai`, `@byline/ai/plugins/text` and `@byline/ai/plugins/lexical` in the client `optimizeDeps.include` list with `@byline/ai/assistant` and `@byline/ai/i18n`.

**A new `ai.use` ability, granted to no role.** The server decides who may use the assistant: an administrator needs `ai.use` and the ability to create or update the document being edited, and at least one provider API key must be configured. The upgrade grants `ai.use` to no role and runs no migration, so after upgrading only super-admins see the assistant. Grant `ai.use` to the roles that should have it from the role's permissions page.

**Models are configured on the server.** Provider API keys are still read from the server environment (`OPENAI_API_KEY`, `GOOGLE_API_KEY`, `ANTHROPIC_API_KEY`, with `AI_DEFAULT_PROVIDER` choosing the default). With no further configuration the assistant offers the curated models of every provider that has a key. Call `configureAiAssist()` from `@byline/ai/server` to offer a list of your own. The browser never names a model the server has not offered.

**Interface strings.** The assistant's strings ship for the same eight interface locales as the admin bundle. The strings other than English are machine-drafted and have not been reviewed by native speakers.

**`@byline/admin`** added the assistant seam: an optional `assistant` registration on the admin configuration, rendered by the document form as a provider, a panel, an opener and a per-field button, with guarded writes that refuse to overwrite a field the editor changed while a run was in flight. The seam is generic and `@byline/admin` does not depend on `@byline/ai`.

**`@byline/core`** added the `assistant` property to `AdminConfig` and the optional `adaptGeneratedValue` capability on `RichTextEditorComponent`.

**`@byline/richtext-lexical`** gave `RichTextField` and every editor built with `lexicalEditor()` the `adaptGeneratedValue` capability, so generated content is shaped to the node types the target field's editor accepts, and is refused when it cannot be.

**`@byline/cli`** updated the installer's templates: a new project registers the assistant, merges its translations, registers the ability and pre-bundles its browser entries. The assistant stays hidden until a provider key is present and the signed-in administrator holds `ai.use`.
