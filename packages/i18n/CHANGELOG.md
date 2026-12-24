# @byline/i18n

## 7.2.0

### Minor Changes

- package review stabilisation: hardened patch paths, stored file locations, filters, locale defaults, accessibility and hooks; added opt-in strict query validation in **`@byline/client`**
  fixed a production build that answered every request with an error (**`@byline/admin`**) and brought the **`@byline/cli`** templates level with the reference application, including the CSS layer-order plugin

### Patch Changes

- Updated dependencies
  - @byline/ui@7.2.0

## 7.1.3

### Patch Changes

- scoped **`@byline/richtext-lexical`** editor css so it no longer leaks into host pages, and fixed committed-hook save warnings, translated default workflow verbs and reduced-motion button ripples
- Updated dependencies
- Updated dependencies [d396dc8]
  - @byline/ui@7.1.3

## 7.1.2

### Patch Changes

- fixed accordion, tabs, checkbox, dropdown and alert behaviour in **`@byline/ui`** and added internal css contracts and `byline-*` hooks across 42 ui modules
- Updated dependencies
- Updated dependencies [ef19ff9]
- Updated dependencies [dff87c5]
  - @byline/ui@7.1.2

## 7.1.1

### Patch Changes

- fixed the **`@byline/ui`** DatePicker Month/Year dropdowns opening behind the calendar popover when `--z-index-popover` is above 100
- Updated dependencies
  - @byline/ui@7.1.1

## 7.1.0

### Minor Changes

- added editorial block labels (**`block.setLabel`** patch, inline rename in the admin blocks field and AI assistant tree) and `defaultValue` for blocks fields

### Patch Changes

- Updated dependencies
  - @byline/ui@7.1.0

## 7.0.0

### Major Changes

- replaced the per-field AI plugins with one **`@byline/ai`** AI Assistant panel beside every document form, gated by a new `ai.use` ability (**breaking**: see the AI assistant upgrade notes)

### Patch Changes

- Updated dependencies
  - @byline/ui@7.0.0

## 6.16.0

### Minor Changes

- sped up storage list and single-document reads (**`findOne`** skips the count via a new `skipTotal` hint, collection-scoped list reads, single-statement PostgreSQL pages) and exported shared document reconstruction from **`@byline/core`**
  fixed **`@byline/cli`** MySQL setup on mysql2 3.26 by honouring `allowPublicKeyRetrieval=true` on loopback connections

### Patch Changes

- Updated dependencies
  - @byline/ui@6.16.0

## 6.15.0

### Minor Changes

- kept editor tabs, collapsed items, focus, scroll position and caret across saves and content-locale switches (#97, #98)

### Patch Changes

- Updated dependencies [7f70552]
- Updated dependencies
  - @byline/ui@6.15.0

## 6.14.1

### Patch Changes

- fixed **`@byline/db-postgres`** storage status flagging restored databases whose varchar check constraints PostgreSQL re-parsed during dump and restore
- Updated dependencies
  - @byline/ui@6.14.1

## 6.14.0

### Minor Changes

- added adapter-owned core storage migrations with journaled `byline storage status`, `adopt` and `migrate` commands for **`@byline/db-postgres`** and **`@byline/db-mysql`**, replacing the cli baseline squash

### Patch Changes

- Updated dependencies
  - @byline/ui@6.14.0

## 6.13.4

### Patch Changes

- fixed relation-summary tiles losing item-view fields such as media thumbnails, and list views ignoring `defaultSort`, when a server had not yet loaded the admin config
- Updated dependencies
  - @byline/ui@6.13.4

## 6.13.3

### Patch Changes

- fixed toggling a field's `localized` flag (reads convert old rows, saves repair them) and preserved translations by item `_id` across structural single-locale saves
- 86b0ec4: Reject duplicate array and block item IDs within each container on ordinary content writes. Field validation identifies the container and conflicting item positions. IDs may repeat in separate containers; missing IDs retain positional matching, and historical restore keeps its validation exemption.
  
  Explain blocked saves when stored content cannot be reconstructed during a collection mutation read or an all-locale merge. This includes collection value-only saves and damaged singletons that can still be opened for editing. The lifecycle returns a structured repair-required validation error; the admin editor asks for a compatible schema or content migration and retains unsaved edits. Reconstruction diagnostics stay on the server, and unrelated database failures retain their original classification. The strict save behavior is unchanged.
- Updated dependencies
  - @byline/ui@6.13.3

## 6.13.2

### Patch Changes

- fixed **`@byline/cli`** `byline init` overwriting customized vite settings or crashing when updating them, and reported merges that still need hand edits as manual
- Updated dependencies
  - @byline/ui@6.13.2

## 6.13.1

### Patch Changes

- fixed thrown server-function responses reaching the client as 200 under nitro 3 release candidates by disabling srvx fastresponse in **`@byline/host-tanstack-start`** hosts, and pinned nitro 3.0.261029-rc in **`@byline/cli`**
- Updated dependencies
  - @byline/ui@6.13.1

## 6.13.0

### Minor Changes

- added provisional extraction provider contracts, verified source reads and the new **`@byline/extraction-conformance`** kit

### Patch Changes

- Updated dependencies
  - @byline/ui@6.13.0

## 6.12.1

### Patch Changes

- fixed **`@byline/host-tanstack-start`** analytics navigation events to report the public URL under router rewrites, and updated dependencies including lexical 0.53
- Updated dependencies
  - @byline/ui@6.12.1

## 6.12.0

### Minor Changes

- recorded stored-file content identity (SHA-256 `fileHash` and storage validators) with bound storage reads and an idempotent backfill, and fixed **`@byline/ai`** structured generation on Claude Opus 5.5 and Sonnet 5.5

### Patch Changes

- Updated dependencies
  - @byline/ui@6.12.0

## 6.11.0

### Minor Changes

- 4bb2631: Reserve the host overrides layer below Tailwind utilities in UI stylesheets.
  Export a browser-safe layer statement and a PostCSS integration from
  `@byline/ui/css-layers`. Keep normal UI declarations layered, including the
  screen-reader utility, so direct host utilities can override the same property.
  Align the editor's existing full layer prelude with the shared order.
  
  Move CMS, host, editor and AI styles into the CMS sublayer of byline-components.
  The primitive sublayer precedes it; host overrides and direct utilities remain
  above both. Remove the old important checkbox-width workarounds.
  
  This release changes CSS precedence in the CMS, including the document editor,
  admin fields, host screens and portalled dialogs. Previously unlayered CMS
  styles now participate in the shared layer contract. Direct Tailwind utilities
  and layered host overrides can therefore win where they previously lost.
  
  Before upgrading, move ordinary host CSS (including CSS modules and global
  `a`, `button`, typography and form rules) into named layers. Unlayered host rules
  now outrank CMS styles regardless of specificity. Put site components in
  `components`, kit restyles in `overrides`, and scope public brand overrides away
  from the CMS. Keep the early-head statement and PostCSS plugin together.
  See [the UI kit migration guide](../docs/09-admin-ui/01-ui-kit.md#upgrading-existing-hosts).
  Recheck public pages and CMS screens in both themes against a visual baseline.
  The package versions remain synchronized by the repository's fixed release group;
  this is a coordinated behavior change, not a patch-only styling correction.
  
  Scope the example app's public typography overrides away from CMS routes,
  including body-portalled dialogs. This prevents its public code font size from
  overriding permission-key labels after CMS styles become layered.
- enforced the css layer contract across **`@byline/ui`** and the cms, reserving a host `overrides` layer below tailwind utilities and adding **`@byline/ui/css-layers`**

### Patch Changes

- Updated dependencies [4bb2631]
- Updated dependencies
  - @byline/ui@6.11.0

## 6.10.1

### Patch Changes

- fixed `where` operator objects silently applying only their first operator — every operator now applies (ANDed), and empty or unknown operators throw `ERR_VALIDATION`
- Updated dependencies
  - @byline/ui@6.10.1

## 6.10.0

### Minor Changes

- added integer range facets (`rangeFacets`) and the advertise-only `structuredFilters` capability to the search contract; updated dependencies

### Patch Changes

- Updated dependencies
  - @byline/ui@6.10.0

## 6.9.0

### Minor Changes

- added _unavailableBlocks read warnings for removed block types (content writes now drop them) and copy/download json in the api view; renamed admin config slug to path

### Patch Changes

- Updated dependencies
  - @byline/ui@6.9.0

## 6.8.0

### Minor Changes

- 825075f: Add optional passkey sign-in for admin users, alongside password sign-in, and background cleanup of expired authentication records.
  
  **Passkeys.** Admins can add passkeys from their Account page, sign in with one from the sign-in page, and rename or remove them. Adding, removing or confirming an action with a passkey requires fresh proof with the account's password or one of its own passkeys. Removing a passkey signs that account out everywhere. An admin with the new `admin.users.managePasskeys` ability can review and remove another user's passkeys for account recovery; only a super-admin can manage another super-admin's passkeys. Nobody can create a passkey for someone else. Each recovery removal, whether it succeeds, is denied or fails, is recorded in the audit log. Password sign-in is unchanged and stays available. Passkeys stay off until the site configures its trust settings, described below.
  
  **Cleanup.** Byline now automatically cleans up expired authentication records in the background, retaining ended sign-in records for 30 days. Registering the new tasks is part of the upgrade below.
  
  ## Compatibility
  
  - **Node.js `>=22.22.2` is now required** by every published package and by the CLI's preflight check, because Byline's own dependencies (Vite 8, Vitest 5, jsdom) need it. If you run Node 24, use 24.15 or later.
  - **Custom `AdminStore` implementations must add `passkeys` and `authMaintenance`.** The built-in PostgreSQL and MySQL adapters provide both. Both are required even when passkeys stay off.
  - **`refreshTokens.purgeExpired()` now deletes only legacy refresh tokens:** rows without a login session (`sid IS NULL`) that expired at least 30 days ago, at most 100 per call. Tokens that belong to a login session are kept until the new cleanup task removes the whole ended sign-in, so a replayed old token is still detected as reuse.
  
  ## Upgrading an existing installation
  
  1. **Apply the database upgrade script** before starting the updated application. The scripts are not part of the npm packages; take them from this release's Git tag: `packages/db-postgres/sql/0014_add-passkeys.sql` for PostgreSQL, or `packages/db-mysql/sql/0009_add-passkeys.sql` for MySQL. Apply any earlier scripts you have not yet applied first, in filename order. Both scripts are safe to re-run, and the PostgreSQL script includes the ownership guard. New installations created with `byline init` use the updated baseline and need no script.
  2. **Register the cleanup tasks.** Add `...createAuthMaintenanceTasks(adminStore)` (from `@byline/admin/auth`) to `recurringTasks` in `byline/server.config.ts`. Upgrading the packages alone does not change an existing application's configuration.
  3. **To enable passkeys** (optional), follow the updated CLI templates: build a `passkeys` trust object with `rpId`, `rpName` and exact `origins`, and pass it to `JwtSessionProvider`. Then add `passkeys` and `passkeyRequests` to the server config, where `passkeyRequests` takes `createPasskeyRequestLimiter(adminStore.signInRateLimits, signingSecret)` and your client-IP resolver. The templates read `BYLINE_PASSKEY_RP_ID`, `BYLINE_PASSKEY_RP_NAME` and `BYLINE_PASSKEY_ORIGINS`. Set all of them or none; a partial configuration fails at boot. Passkeys require HTTPS, except on `localhost` during development with `BYLINE_PASSKEY_ALLOW_HTTP_LOCALHOST=true`. A passkey belongs to its relying-party ID, so changing your site's domain later invalidates existing passkeys.
  4. Grant `admin.users.managePasskeys` to any role that should handle passkey recovery.
- added optional passkey sign-in for admin users, background cleanup of expired authentication records and native passkey upgrade scripts

### Patch Changes

- Updated dependencies [825075f]
- Updated dependencies
  - @byline/ui@6.8.0

## 6.7.2

### Patch Changes

- updated dependencies across the workspace, including TanStack Start 1.169
- Updated dependencies
  - @byline/ui@6.7.2

## 6.7.1

### Patch Changes

- fixed **`@byline/client`** public searches returning a page-local `total` and dropping provider facets, a 6.7.0 regression that broke search pagination and facet counts
- Updated dependencies
  - @byline/ui@6.7.1

## 6.7.0

### Minor Changes

- 0760276: Make advertised locales authoritative for public delivery (#102). In a collection with `advertiseLocales: true`, a public read now delivers a translation only while its checkbox is set and the selected published version is complete in it. A complete but unchecked translation behaves like a missing one. The source language is always delivered, whether or not its checkbox is set, and authorized preview can review unchecked translations.
  
  **Locale visibility.** Reads gain `localeVisibility: 'public' | 'editorial'`, defaulting from `status`: `published` or omitted reads are `public`, and `any` reads are `editorial`. `editorial` delivers any complete translation and requires an authenticated actor. The two are independent, so `status: 'published', localeVisibility: 'editorial'` reviews unchecked translations of the published version. `_bypassBeforeRead` skips `beforeRead` scoping only, never locale visibility. Collections without `advertiseLocales` keep completeness-based resolution.
  
  **One policy across the read surface.** Core decides eligibility in one place (`resolveReadLocale`), and the Postgres and MySQL adapters apply it identically before projection, hooks and queries:
  
  - `fallback` reads select the first eligible locale, ending at the source;
  - `omit` excludes the document;
  - public `empty` reads withhold localized values.
  
  Localized `where` filters, sorts, list text queries, relation hops and tree structural reads evaluate each document in the locale it is shown in. Populated relation targets resolve under their own collection's checkboxes. Save-time rich-text embeds always read targets with public visibility, so an editor's save cannot copy an unchecked translation into a snapshot.
  
  **`resolvedLocale`.** Every reconstructed `ClientDocument`, populated target and tree node now carries `resolvedLocale: string | null`: the locale its fields were selected in. It is `null` for a withheld public exact read, a `locale: 'all'` read, or a locale-agnostic version. Locale-agnostic results also report `_localeAgnostic` on every read surface. Public reads keep exposing `_availableVersionLocales` for the selected published version, including complete unchecked locales; the checkbox controls delivery of translated values, not secrecy about translation activity.
  
  **Search.** Indexing pins `localeVisibility: 'public'`, so an index slice holds only the source and checked, complete translations. The reference and scaffolded hooks reindex on `requested.path || requested.availableLocales`, including no-op reconciliation retries. Every public search re-checks each hit's locale, even without `beforeRead`, and hydrates in the hit's own locale with no source substitution. Public search results therefore use the restricted convention:
  
  - `total` is the number of surviving hits on the returned page;
  - provider facets are omitted;
  - a page can be short.
  
  **Rich text.** Read-time population replaces copied target values rather than merging them. A link whose target yields no path loses its old path and is marked `_resolved: false`. An inline image whose media is missing, denied or unusable loses its copied image data and preview.
  
  **Admin and preview.** One preview toggle now describes itself as showing saved drafts and withheld translations. The Preview button keeps the selected content locale even when it is unchecked, and says that unsaved changes are not included. The advertised-locales widget explains the public delivery rule. The source row states that the source stays available while published, whatever its checkbox. The save confirmation explains that checking an already-published translation makes it public as soon as the save commits, while a draft-only translation stays hidden until published. All eight admin bundles are updated.
  
  ## Compatibility
  
  Two public-read changes apply to **every** collection, whether or not it advertises locales:
  
  - **Public `onMissingLocale: 'empty'` withholds incomplete additional translations.** An exact public read could previously return a partial translation's stored values; it now returns empty localized fields with non-localized values intact. Editorial `empty` reads still return partial values for editing.
  - **Public reads reject `locale: 'all'`** with `ERR_VALIDATION`. Multi-locale reads are editorial: pass `status: 'any'` or `localeVisibility: 'editorial'` with an authenticated actor.
  
  In collections that advertise locales, **complete translations that were never checked stop being publicly delivered.** Before upgrading, review each document's advertised locales and check the translations you intend to publish. No translation is checked automatically, and no schema or data migration is required. After upgrading, rebuild each search index (`client.collection(path).reindex()` or the admin Reindex button) and clear application caches with your existing procedures.
  
  Public search totals are now page-local for every public search, not only restricted ones. A results page that shows "N results" from a public search shows the hits on that page.
  
  A combined content and advertised-locale save is one request and one guarded transaction: both commit or neither does. This was already the storage behaviour; the admin copy and documentation now describe it correctly.
  
  Withdrawal has the same limits as unpublish:
  
  - fresh origin reads change immediately;
  - local caches clear through the reference hooks;
  - cluster fan-out is best-effort;
  - CDN responses remain until their TTL unless purged;
  - rich-text snapshots saved into other documents keep their copied values until those documents are refreshed or re-saved.
  
  Hosts building preview URLs should keep the editor's selected `locale` and apply their public routing rule. The scaffolded Pages builder no longer uses the admin interface default for the prefix. See `docs/08-internationalization/03-content-locales.md`.

### Patch Changes

- @byline/ui@6.7.0

## 6.6.0

### Minor Changes

- fixed **`@byline/cli`** rejecting apps that were not on the very latest release, and clarified the database login prompt during setup
  updated the starter templates to the `position` block option and a typed block registry

### Patch Changes

- Updated dependencies
  - @byline/ui@6.6.0

## 6.5.0

### Minor Changes

- added optional click-through links to inline images in **`@byline/richtext-lexical`**, targeting a Byline document or an arbitrary url, with the document target refreshed on save and read and its anchor dropped rather than broken when that target goes away
  migrated to the Lexical 0.51 code and serialization apis, and made the password reveal toggle keyboard accessible across every admin password field

### Patch Changes

- Updated dependencies
  - @byline/ui@6.5.0

## 6.4.0

### Minor Changes

- 0759244: Enforce the declared field contract on document writes, close a creation-status authorization gap, and fix a set of editor correctness defects found alongside them.
  
  **Validation.** Core lifecycle services now validate the prepared document immediately before writing a content version, recursively through groups, array items and declared block variants, after hooks, normalization and counter assignment. The admin performs the same checks before submission, exempting condition-hidden fields and pending uploads. Field errors travel as `ERR_VALIDATION` with `details.reason: 'invalid_document_fields'` and an `issues` array of `{ field, message, kind }`, decoded safely by `getDocumentFieldValidationDetails`. Array and block paths use stable item identities, nested errors contribute to tab badges, and a server rejection preserves the editor's unsaved edits.
  
  Restoring a historical version is exempt from that gate, because a historical version cannot be corrected through ordinary editing before it is restored. The restore still reports what today's rules object to, so the editor knows what to fix before its next save, which is validated in full. Duplication and locale copies keep the gate and now name their offending fields instead of showing a generic failure.
  
  **Authorization.** Document creation rejects an undeclared initial status, and a non-default initial status requires `changeStatus`, plus `publish` when selecting published. The checks cover both the explicit option and the legacy `data.status` fallback, before and after preparation. Creating at the workflow's configured default remains authorized by `create` alone, including published-only workflows.
  
  **Editor.** Superseded asynchronous field hooks can no longer overwrite newer input or newer errors; submission waits for active field changes and retains submit-time hook errors. A partially failed upload batch adopts its successes, so a retry transports only the files that failed. Form state moved to `useSyncExternalStore` with structural sharing, so a write between render and subscription is no longer missed. A parked system-field confirmation holds one payload that re-entry cannot replace. Built-in widgets honour `readOnly` consistently, including structural controls and the descendants of groups, arrays and blocks.
  
  ## Compatibility
  
  Four changes can alter how an existing schema behaves.
  
  - **`email` and `url` validation rules are now enforced.** They previously called Zod's `.describe()` rather than `.email()` / `.url()`, so they validated nothing. A collection declaring `validation: { rules: [{ type: 'email' }] }` over data that was never checked will start refusing saves.
  
  - **Declared field requirements apply to every content save, including drafts.** An older document missing a field that has since become required stays readable, but must supply that field on its next content save. Restore is the exception above. If incomplete drafts are intentional for a collection, mark those fields `optional`.
  
  - **A schema-author callback that throws is reported rather than propagated.** A `validate` or `condition` function, or a `custom` entry in `validation.rules`, that throws on data it did not anticipate now yields a `could not be validated` field error and blocks the save, where it previously escaped as an opaque error. The exception itself is logged server-side and never reaches the browser. A throwing `condition` leaves its field visible rather than taking the render down.
  
  - **SDK callers passing an explicit `status` to `create()` now need the matching abilities.** Ordinary admin creation is unaffected: it uses the collection's configured default status.
  
  `condition` remains a rendering hint that the lifecycle does not evaluate. Express a requirement that applies only in particular circumstances with `optional: true` plus a `validate` callback, which both sides enforce. See `docs/10-api-reference/03-fields.md`.
- enforced the declared field contract on every content save and required publication abilities for a non-default initial status, with version restore exempt so historical content stays recoverable
  fixed stale asynchronous field hooks, repeated uploads after a partial failure, missed form subscriptions and inconsistent read-only presentation in the editor

### Patch Changes

- Updated dependencies
  - @byline/ui@6.4.0

## 6.3.0

### Minor Changes

- added a relation-picker create link and explicit refresh, with host-supplied create-affordance capabilities on field services
  scoped form and field DOM ids per form instance, fixing id collisions and submit leakage from portalled child forms

### Patch Changes

- Updated dependencies
  - @byline/ui@6.3.0

## 6.2.1

### Patch Changes

- extracted **`@byline/admin`**'s form submission, layout and page chrome out of FormContent
  widened save re-entry protection to cover validation through submission
- Updated dependencies
  - @byline/ui@6.2.1

## 6.2.0

### Minor Changes

- made the admin tab strip overflow-aware, with horizontal scrolling, drag-to-scroll on desktop and an all-tabs menu when tabs exceed the column
  closed the tablist accessibility gaps: roving tabindex, arrow/Home/End traversal and aria-controls panel wiring
- b07fdec: Made the admin tab strip overflow-aware. A collection may declare any number of tabs while the column holding them is fixed, so the strip now scrolls horizontally and grows a menu listing every tab once the tabs exceed the column. Tabs keep their declared order and never move as a result of being selected.
  
  Also closes the tablist's standing accessibility gaps: roving tabindex, arrow/Home/End traversal, and `aria-controls` wiring to the panels, which the form renderer and history view now mark up as tabpanels.
  
  `AdminTabs` takes a new required `idBase` prop, used to derive the tab and panel ids; the exported `tabTriggerId` / `tabPanelId` helpers build the matching panel ids. Custom callers of `AdminTabs` must pass it and mark their panel up as a `tabpanel`.
  
  The markup gained a scrolling viewport between the strip container and the tablist. `.byline-admin-tabs` is now the outer strip rather than the tablist itself, and the tablist has its own `.byline-admin-tablist` handle — stylesheets overriding `.byline-admin-tabs` for tab layout (`gap`, `display`) should move those rules to `.byline-admin-tablist`.

### Patch Changes

- Updated dependencies
  - @byline/ui@6.2.0

## 6.1.0

### Minor Changes

- added `CollectionAdminConfig.lockPath` — a collection can declare its document paths managed, rendering the admin path widget read-only in both create and edit mode

### Patch Changes

- Updated dependencies
  - @byline/ui@6.1.0

## 6.0.3

### Patch Changes

- fixed admin list sort direction in **`@byline/host-tanstack-start`** when the host router preserves URL search values as strings — `desc=false` now reads as ascending in collection, admin-user, and version-history lists
- Updated dependencies
  - @byline/ui@6.0.3

## 6.0.2

### Patch Changes

- fixed field-level list sort direction on tied and empty values in **`@byline/db-postgres`** and **`@byline/db-mysql`**
  added an analytics timeseries hover card and a sticky per-user dashboard period
- Updated dependencies
  - @byline/ui@6.0.2

## 6.0.1

### Patch Changes

- **`@byline/ui`** stopped publishing the `development` export condition, which pointed consumers at TypeScript source inside `node_modules`
- Updated dependencies
- Updated dependencies [75a5207]
  - @byline/ui@6.0.1

## 6.0.0

### Major Changes

- **`@byline/richtext-lexical`** made a field's resolved editor decide which structures it accepts, adapting stored content on load
  **`@byline/search-postgres`** repaired installations left without the search index metadata table

### Minor Changes

- 41c1f11: **`@byline/richtext-lexical`** made a richtext field's resolved editor decide which structures it accepts, not merely which controls it offers.
  
  **API changes.** `EditorSettings.options` is replaced by `mode`, `markdownShortcuts`, `controls` and `debug`, with no alias — every flag under `controls` hides an affordance and none restricts content. The `Nodes` export is renamed `READABLE_NODES` and is no longer a registration list; it is the vocabulary the normalizer and capability manifest work from. A new runtime-free `@byline/richtext-lexical/scan` subpath carries the pre-upgrade scanning API.
  
  **Content behaviour.** Removing an extension now removes its node registration as well as its controls, so a field configured without headings no longer accepts one by paste, by Markdown, or from storage. Existing documents are unaffected on disk: content a field no longer supports is adapted when the editor loads it — a heading becomes a paragraph, text preserved — and the reader is told. Content with no safe conversion, such as an image or an embed, is never restructured; that field opens read-only instead. **Stored values do not change until that field is edited and saved.** SDK reads, Markdown export and every other consumer continue to see documents exactly as written.
  
  **Before upgrading**, generate a capability manifest (`pnpm byline:richtext-manifest` — no browser required) and scan stored documents against it. The scan is read-only and exits non-zero if any value would open read-only or any field's capabilities cannot be measured. See [Richtext field capabilities](https://github.com/Byline-CMS/bylinecms.dev/blob/main/docs/09-admin-ui/04-richtext-capabilities.md).
  
  **`@byline/i18n`** added the admin-bundle keys for the editor's content-adaptation notices across all eight locales.

### Patch Changes

- Updated dependencies
  - @byline/ui@6.0.0

## 5.2.0

### Minor Changes

- refreshed **`@byline/ai`**'s curated provider model lists to the current text-handling generations — each provider now offers a flagship, balanced, and low-cost option, with new defaults
  
  fixed the release publish script so a failed `npm publish` propagates out instead of reporting success

### Patch Changes

- Updated dependencies
  - @byline/ui@5.2.0

## 5.1.4

### Patch Changes

- **`@byline/admin`** capped analytics dashboard cards at ten rows with a paged view-all dialog and localised country names
- Updated dependencies
  - @byline/ui@5.1.4

## 5.1.3

### Patch Changes

- **`@byline/host-tanstack-start`** renewed expired admin sessions in place on admin navigation and recovered the public admin bar and preview mode after access expiry
  replaced the sign-in session check text with a spinner and styled its error states
- Updated dependencies
  - @byline/ui@5.1.3

## 5.1.2

### Patch Changes

- Fixed **`@byline/db-postgres`**, **`@byline/analytics-postgres`** and **`@byline/search-postgres`** publishing `pg` types in their public declarations while `@types/pg` was only a devDependency, which left consumers with an untyped `pool` and implicit-any errors in their own code.
- Updated dependencies
  - @byline/ui@5.1.2

## 5.1.1

### Patch Changes

- Styled and translated the account-mismatch session interstitial in **`@byline/host-tanstack-start`** — it now renders a centred card using the admin's own typography and colour tokens, with UI Kit buttons, across all eight admin locales.
- Updated dependencies
  - @byline/ui@5.1.1

## 5.1.0

### Patch Changes

- @byline/ui@5.1.0

## 5.0.0

### Major Changes

- f8ece18: Require document-wide optimistic-concurrency observations for every existing-document mutation. Editable SDK reads now return a document revision, successful mutations return the next revision, and stale or missing observations fail closed across core, both database providers, the SDK, and the TanStack host.
  
  The admin editor retains unsaved work after a conflict, blocks further mutations, and requires an explicit reload-and-discard action. Metadata and structural changes participate in the same revision contract, and affected scheduled publications require reconfirmation.
  
  Existing PostgreSQL and MySQL installations must use the provider-specific fenced cutover runbooks and numbered native SQL upgrades before starting the new packages. Rolling mixed-version writers and rollback to an old writer after reopening writes are unsupported. The CLI includes synchronized fresh-install baselines for new databases; package installation does not update copied maintenance scripts in an existing application.

### Patch Changes

- @byline/ui@5.0.0

## 4.19.0

### Patch Changes

- 77e5ace: Showed a pending state while a document form saves, and kept the editor's keyboard position
  
  The form marks itself busy for the whole in-flight save, with the Save button holding its width so the actions row no longer shifts. The busy announcement moved to a live region outside the inert subtree, where assistive technology can actually reach it, and focus is captured before the form goes inert and restored afterwards instead of being dropped onto the document body.
- @byline/ui@4.19.0

## 4.18.0

### Minor Changes

- Added provider-neutral field-scoped full-text search queries with client pass-through
  
  Fixed the admin list pager so page changes scroll back to the top

### Patch Changes

- Updated dependencies
  - @byline/ui@4.18.0

## 4.17.0

### Minor Changes

- added singleton document resources — a single named document slot with its own schema, lifecycle, typed client handle, and admin editor
  fixed dirty-state loss on failed form saves and corrected restore confirmation copy for single-status workflows

### Patch Changes

- Updated dependencies
  - @byline/ui@4.17.0

## 4.16.0

### Minor Changes

- Analytics

### Patch Changes

- 4b94573: Add the portable privacy-focused analytics contract, browser agent, PostgreSQL and MySQL stores with independent numbered migrations, and the TanStack Start admin integration.
- Updated dependencies
  - @byline/ui@4.16.0

## 4.15.0

### Minor Changes

- added scheduled publication — arm, suspend on edit, re-confirm, and an operational admin queue — driven by a new in-process recurring-task scheduler
  added the MySQL scheduler adapter so both canonical adapters pass the shared conformance suite unchanged

### Patch Changes

- Updated dependencies
  - @byline/ui@4.15.0

## 4.14.1

### Patch Changes

- fixed the admin dashboard showing a zero total for collections with stats turned off, and pinned the admin menu drawer so it stays in view while the admin area scrolls
- Updated dependencies
  - @byline/ui@4.14.1

## 4.14.0

### Minor Changes

- added admin dashboard collection groups — an ordered `AdminConfig.collectionGroups` registry that collections join by key via `CollectionAdminConfig.group`, boot-validated and additive (omit it and the dashboard is unchanged)
  fixed the dashboard showing collections the administrator cannot read, which previously rendered every status tile as zero and was indistinguishable from an empty collection

### Patch Changes

- Updated dependencies
  - @byline/ui@4.14.0

## 4.13.1

### Patch Changes

- fixed **`@byline/richtext-lexical`** inline-image previews serving a stale URL in the editor after an upload was re-keyed or regenerated
- Updated dependencies
  - @byline/ui@4.13.1

## 4.13.0

### Minor Changes

- added a bundled Thai (`th`) admin interface locale to **`@byline/i18n`**
  fixed the admin route progress bar against TanStack Router's removal of `isTransitioning`

### Patch Changes

- Updated dependencies
  - @byline/ui@4.13.0

## 4.12.0

### Minor Changes

- c6ee4b5: Renamed Byline's admin-language configuration and APIs to distinguish them from a host frontend's interface language. Configuration now uses `i18n.admin`; locale resolution and persistence APIs use `AdminLocale`; authored locale tuples use `adminLocales`, named default constants, and `nativeName` display values.

### Patch Changes

- @byline/ui@4.12.0

## 4.11.2

### Patch Changes

- fixed **`@byline/richtext-lexical`** and **`@byline/ai`** command payload types for lexical 0.49, including an inline-image enter handler that could throw on IME input

  **`@byline/cli`** wire prompt now names the vite.config.ts backup file

- Updated dependencies
  - @byline/ui@4.11.2

## 4.11.1

### Patch Changes

- replaced classnames with clsx across all packages, fixing a cold-start vite optimizer error that broke admin modules in cli-installed apps
- Updated dependencies
  - @byline/ui@4.11.1

## 4.11.0

### Minor Changes

- released document paths on soft delete so a new document can claim a deleted document's path, enforced live-only in **`@byline/db-postgres`** and **`@byline/db-mysql`**
  soft delete now retains uploaded sources and generated variants; existing installations must apply the numbered native `sql/` upgrade script for their provider

### Patch Changes

- Updated dependencies
  - @byline/ui@4.11.0

## 4.10.2

### Patch Changes

- fixed a fresh install failing to hydrate: use-sync-external-store is now installed as a host dependency, and `@byline/i18n/react` is pre-bundled so one <I18nProvider> instance serves the whole admin
  fixed `byline init` reporting an already-merged `vite.config.ts` as complete instead of bringing Byline-owned settings up to date
- Updated dependencies
  - @byline/ui@4.10.2

## 4.10.1

### Patch Changes

- fixed `byline init` leaving a fresh TanStack Start app unable to boot, by merging Byline's required Vite settings into an existing `vite.config.ts`
  fixed scaffolded seed and import scripts hanging instead of exiting once their work committed
- Updated dependencies
  - @byline/ui@4.10.1

## 4.10.0

### Minor Changes

- added MySQL as a first-class `byline init` / `byline setup` database choice, with per-adapter squashed baselines refused on any occupied database
  pinned `@byline/db-*` exactly to the CLI release carrying its baseline

### Patch Changes

- Updated dependencies
  - @byline/ui@4.10.0

## 4.9.0

### Minor Changes

- added portable multilingual search analysis with built-in PostgreSQL and MySQL full-text providers, shared provider conformance, and original-text highlighted snippets
  hardened query analysis against quadratic identifier scanning and preserved SKU/version constituent recall

### Patch Changes

- Updated dependencies
  - @byline/ui@4.9.0

## 4.8.0

### Patch Changes

- @byline/ui@4.8.0

## 4.7.0

### Patch Changes

- @byline/ui@4.7.0

## 4.6.2

### Patch Changes

- fixed the collection editor losing its return-to-list page and filters across the preview round-trip (**`@byline/host-tanstack-start`**)
  hardened the admin-preferences migration to reassign table ownership to the app role (**`@byline/db-postgres`**)
- Updated dependencies
  - @byline/ui@4.6.2

## 4.6.1

### Patch Changes

- squashed the drizzle migration series into a single baseline migration and synced the `@byline/cli` scaffold template so fresh installs provision the `byline_admin_user_preferences` table
- Updated dependencies
  - @byline/ui@4.6.1

## 4.6.0

### Minor Changes

- added per-user list-view preferences (page-size + sort persistence) and return-to-list editor state, backed by a new `byline_admin_user_preferences` table and admin-preferences module

### Patch Changes

- Updated dependencies
  - @byline/ui@4.6.0

## 4.5.0

### Minor Changes

- added ComboButton menu icons, MarkdownIcon, and a dropdown anchor prop to `@byline/ui`
  fixed modal overlay-click dismissal and nested-heading anchor id derivation

### Patch Changes

- Updated dependencies
  - @byline/ui@4.5.0

## 4.4.1

### Patch Changes

- fixed admin form paths losing their target after a block or array reorder — items are now addressed by stable id, so edits, conditions and deferred uploads follow their own item. **`FieldHookContext.path`** and hook `setFieldValue` paths now use `[id=…]` selectors instead of positional indices

  tightened field path validation in **`@byline/core`** — bracket characters are rejected in field and block names, and a malformed path is reported as malformed rather than as a wrong-dialect index

- Updated dependencies
  - @byline/ui@4.4.1

## 4.4.0

### Minor Changes

- fixed upload fields declared inside blocks — **`@byline/admin`** now renders the drop zone and resolves `upload.context` against the addressed block
  added a shared field path grammar in **`@byline/core`**; boot now rejects unresolvable `search` config names and malformed patch paths

### Patch Changes

- Updated dependencies
  - @byline/ui@4.4.0

## 4.3.0

### Minor Changes

- arrays inside blocks are now fully editable and drag-sortable, and dotted schema-path keys let field admin overrides reach nested declarations (`faq.answer`);
  fixed patch aliasing that duplicated array items added inside a just-added block, and array items now validate against their child field schemas

### Patch Changes

- Updated dependencies
  - @byline/ui@4.3.0

## 4.2.0

### Minor Changes

- added per-block admin config (`defineBlockAdmin`) and a dedicated `code` field with a CodeMirror 6 admin widget
  added `upload.location` storage scoping, friendly upload keys with a configurable filename slugifier, and `itemViewSort` for relation pickers

### Patch Changes

- Updated dependencies
  - @byline/ui@4.2.0

## 4.1.0

### Minor Changes

- moved the typed server clients to `@byline/client/server` (Register declaration merge, `HostRequestBridge` seam in core) and app collection types to the new `@byline/generated-types` stub — codegen format 2, app-local `clients.server.ts` shim removed

### Patch Changes

- Updated dependencies
  - @byline/ui@4.1.0

## 4.0.0

### Major Changes

- introduced a host-agnostic `ServerConfig.hooks` registry (server-only lifecycle/upload hooks leave portable schemas) and hardened read-authorization, tree, delete, and routing boundaries
  made the mandatory `IDbAdapter` transaction/audit contract, resolved `routes.signIn`, and request-stable `RequestContext` factories the v4 baseline

### Patch Changes

- Updated dependencies
  - @byline/ui@4.0.0

## 3.21.0

### Minor Changes

- added **`@byline/client`** collection-type inference and a **`@byline/core`** deterministic type emitter for generating application collection types
  fixed hasMany relation, decimal, and file-size field-data types and canonicalized numeric writes across **`@byline/core`** / **`@byline/db-postgres`**

### Patch Changes

- Updated dependencies
  - @byline/ui@3.21.0

## 3.20.4

### Patch Changes

- added `listSearch` schema key, decoupling admin list-view search from `search.body`
- Updated dependencies
  - @byline/ui@3.20.4

## 3.20.3

### Patch Changes

- added configurable `defaultSort` for collection list views in **`@byline/admin`** and default padding for combo-button items in **`@byline/ui`**
- Updated dependencies
  - @byline/ui@3.20.3

## 3.20.2

### Patch Changes

- added a rounded frame + below-frame help text to **`@byline/admin`** relation fields, and fixed **`@byline/richtext-lexical`** settings forwarding resurrecting a removed InlineImageExtension
- Updated dependencies
  - @byline/ui@3.20.2

## 3.20.1

### Patch Changes

- fixed **`@byline/richtext-lexical`** merging field-level `editorConfig` over the registered editor config
- Updated dependencies
  - @byline/ui@3.20.1

## 3.20.0

### Minor Changes

- added virtual fields — hooks-visible computed values that are never persisted to storage
  fixed array item removal silently no-opping so removed items reappeared on save

### Patch Changes

- Updated dependencies
  - @byline/ui@3.20.0

## 3.19.0

### Minor Changes

- added full hook control over upload storage keys, upload context, and storage move/exists, plus scoped counters and a save-first upload gate

### Patch Changes

- Updated dependencies
  - @byline/ui@3.19.0

## 3.18.0

### Patch Changes

- @byline/ui@3.18.0

## 3.17.1

### Patch Changes

- fixed upload fields nested in group/array/blocks — recursive upload-field discovery, upload transport resolution, and storage cleanup on delete
- Updated dependencies
  - @byline/ui@3.17.1

## 3.17.0

### Minor Changes

- added conditional field visibility (`condition` on schema fields) and cross-field writes via the field-hook context's `setFieldValue`

### Patch Changes

- Updated dependencies
  - @byline/ui@3.17.0

## 3.16.1

### Patch Changes

- fixed nested file/image uploads not rendering in array and group fields by threading `collectionPath` through
- Updated dependencies
  - @byline/ui@3.16.1

## 3.16.0

### Minor Changes

- added cross-collection zone search + hydrate (`client.search({ zone })`) and row-level authorization on search; added `hasMany` multi-select relation picker and `$some` / `$every` / `$none` query quantifiers

### Patch Changes

- Updated dependencies
  - @byline/ui@3.16.0

## 3.15.2

### Patch Changes

- fixed **`@byline/core`** `buildSearchDocument` so `search.body` entries that name a container field (`blocks` / `array` / `group`) are walked recursively, indexing nested richtext/text leaves — block-based prose was previously absent from the search index
- Updated dependencies
  - @byline/ui@3.15.2

## 3.15.1

### Patch Changes

- fixed `@byline/search-postgres` `migrate()` crashing under a bundled production server (Nitro) by embedding its SQL — it previously read the `.sql` files relative to `import.meta.url`, which a bundle breaks (ENOENT on boot)
- Updated dependencies
  - @byline/ui@3.15.1

## 3.15.0

### Minor Changes

- added full-text search: new `@byline/search-postgres` provider, the `SearchProvider` seam in `@byline/core`, `client.collection().search()`, lifecycle indexing + reindex, and the docs search frontend
  added the `lexicalToText` richtext extractor and generalised the relation `picker` config to `admin.itemView`

### Patch Changes

- Updated dependencies
  - @byline/ui@3.15.0

## 3.14.0

### Minor Changes

- added hasMany ordered multi-target relations — schema flag, indexed array storage, array-of-envelopes populate, and a drag-reorder/add/remove editor widget

### Patch Changes

- Updated dependencies
  - @byline/ui@3.14.0

## 3.13.3

### Patch Changes

- fixed admin theme switch being clobbered on navigation and blocks/array field items disappearing across tab switches
- Updated dependencies
  - @byline/ui@3.13.3

## 3.13.2

### Patch Changes

- refined `@byline/ui` prose typography — looser list-item spacing and primary-colored `ul` disc markers — plus normal-weight alert titles
- Updated dependencies
  - @byline/ui@3.13.2

## 3.13.1

### Patch Changes

- refined `@byline/ui` prose typography styles alongside docs index layout and prev/next css updates
- Updated dependencies
  - @byline/ui@3.13.1

## 3.13.0

### Minor Changes

- Document trees + squashed migration baseline.

  **Document trees (`tree: true` collections).** Self-referential collections can opt into a single-parent, ordered, document-grain hierarchy — the backbone for documentation / book sites. Includes the storage reshape, tree commands and `@byline/client` tree API (`placeTreeNode` / `removeFromTree` / `getSubtree` / `getAncestors` / `getTreeParent`), the admin tree list view (drag-to-reorder + re-parent) and sidebar placement widget, hierarchical public URLs (splat handler with canonical 301 / status-at-edge 404, HTML + `.md`), tree-rendered nav and prev/next, and tree-aware sitemap / `llms.txt` enumeration. `byline init` now scaffolds the docs collection in tree mode.

  **Migrations — squashed baseline.** The Drizzle migrations are squashed to a single `0000_ordinary_rhino.sql` baseline. **Fresh installs need no action** — `drizzle:migrate` applies the baseline.

  **⚠️ Existing-site migration.** A database already provisioned on a previous release must **not** re-run the squashed baseline. To adopt `tree: true` collections, apply the standalone DDL that reshapes `byline_document_relationships` from the dormant many-to-many edge list into the single-parent ordered adjacency model:

  ```sh
  psql "$DATABASE_URL" -f packages/db-postgres/sql/0004_document_relationships.sql
  ```

  The table is dormant and empty by contract, so this is pure DDL with **no data backfill**. The script lives in the GitHub repository (the published `@byline/db-postgres` package ships `dist` only, not `sql/`). See `packages/db-postgres/sql/0004_document_relationships.sql` and `docs/DOCUMENT-TREE.md` for the full reshape and invariants.

### Patch Changes

- Updated dependencies
  - @byline/ui@3.13.0

## 3.12.2

### Patch Changes

- fixed a **`@byline/ui`** drawer console warning by wrapping the popup in Base UI's viewport; refactored the **`@byline/admin`** form-renderer / form-context internals (no behavioural change)
- Updated dependencies
  - @byline/ui@3.12.2

## 3.12.1

### Patch Changes

- **`@byline/richtext-lexical`** editor loading placeholder now renders a document-shaped skeleton (heading, paragraphs, image, sub-heading) instead of a flat block of shimmer rows
- Updated dependencies
  - @byline/ui@3.12.1

## 3.12.0

### Minor Changes

- added Spanish, German, Italian, Simplified Chinese and Korean admin interface translations, plus an account colour-theme switch (light/dark/system)
  localised the account preferences drawer and moved the language menu off Tailwind to a CSS module

### Patch Changes

- Updated dependencies
  - @byline/ui@3.12.0

## 3.11.3

### Patch Changes

- polished the admin shell UI — compact menu-drawer items now render as square icon buttons
- Updated dependencies
  - @byline/ui@3.11.3

## 3.11.2

### Patch Changes

- added the `/admin/activity` route to the **`@byline/cli`** scaffold template so a fresh `byline init` wires the system activity area — the template had every other admin route but not activity, so fresh installs rendered the Activity menu item yet 404'd on the route (existing apps add the one-line route file themselves)
- Updated dependencies
  - @byline/ui@3.11.2

## 3.11.1

### Patch Changes

- fixed **`@byline/admin`** packaging so the `admin-activity` subpath is exposed in `publishConfig.exports` — the v3.11.0 subpath was declared only in the top-level `exports`, so the published package omitted it and broke downstream production builds importing `@byline/admin/admin-activity`
- Updated dependencies
  - @byline/ui@3.11.1

## 3.11.0

### Minor Changes

- added the system activity area (`/admin/activity`) — a paged, filterable feed over the version-stream + audit-log union, gated by the new `admin.activity.read` ability (audit Workstream 4)
  added hover tooltips to the collapsed admin sidebar menu icons

### Patch Changes

- Updated dependencies
  - @byline/ui@3.11.0

## 3.10.1

### Patch Changes

- fixed a dev-only hydration crash from the use-sync-external-store CJS shim and made the **`@byline/db-postgres`** audit-log migration superuser-safe
  migrated host/webapp server fns off the deprecated `createServerFn().inputValidator()`
- Updated dependencies
  - @byline/ui@3.10.1

## 3.10.0

### Minor Changes

- added the document-grain audit log: atomic audit rows for status, deletion, path, and available-locale changes, a gated auditLog() read, and a tabbed document-history view

### Patch Changes

- Updated dependencies
  - @byline/ui@3.10.0

## 3.9.0

### Minor Changes

- added a request-scoped `withTransaction` capability to the Postgres adapter — multiple storage commands now commit or roll back atomically via AsyncLocalStorage propagation, with no transaction handle threaded through their signatures
  fixed a v3.8.0 regression where script/seed writes with a non-UUID actor (e.g. the docs import) crashed on the new `created_by` column — such system writes now persist NULL

### Patch Changes

- Updated dependencies
  - @byline/ui@3.9.0

## 3.8.0

### Minor Changes

- added a per-version audit trail — the acting user and action behind every document version — surfaced as an audit strip in the admin history view
  fixed the history view to derive its identity column from useAsTitle and to keep page-size changes on the history route

### Patch Changes

- Updated dependencies
  - @byline/ui@3.8.0

## 3.7.0

### Minor Changes

- markdown export: added the one-way `lexicalToMarkdown` serializer (**`@byline/richtext-lexical/server`**) and the `documentToMarkdown` assembler + `fields.richText.toMarkdown` seam (**`@byline/core`**) — the agent-readable surface behind `.md` routes and `llms.txt` (see docs/MARKDOWN-EXPORT.md)

### Patch Changes

- Updated dependencies
  - @byline/ui@3.7.0

## 3.6.0

### Minor Changes

- create → edit: saving a new document now lands on its edit view instead of the collection list (**`@byline/host-tanstack-start`**); split **`@byline/core`**'s document-lifecycle service into per-operation modules (no behavioural change)

### Patch Changes

- Updated dependencies
  - @byline/ui@3.6.0

## 3.5.1

### Patch Changes

- updated admin forms to set an explicit post method
- Updated dependencies
  - @byline/ui@3.5.1

## 3.5.0

### Minor Changes

- reworked richtext admonitions for full markdown round-trip with doc-import detection; added responsive sizing and transparency to UI alerts

### Patch Changes

- Updated dependencies
  - @byline/ui@3.5.0

## 3.4.1

### Patch Changes

- fixed the **`@byline/richtext-lexical`** admonition markdown transformer so `:::note[Title]` directives convert in the as-you-type shortcut path (not just the source toggle)
- Updated dependencies
  - @byline/ui@3.4.1

## 3.4.0

### Minor Changes

- added a document-level markdown source toggle to the **`@byline/richtext-lexical`** editor, with table + admonition round-trip transformers
  fixed code blocks to scroll horizontally with a pinned line-number gutter instead of wrapping

### Patch Changes

- Updated dependencies
  - @byline/ui@3.4.0

## 3.3.1

### Patch Changes

- refined the immediate-save confirmation modal styling and layout
- Updated dependencies
  - @byline/ui@3.3.1

## 3.3.0

### Patch Changes

- @byline/ui@3.3.0

## 3.2.1

### Patch Changes

- removed lodash-es from the client bundle graph in `@byline/admin` and `@byline/richtext-lexical`, replacing it with local helpers to trim a transitive dependency
- Updated dependencies
  - @byline/ui@3.2.1

## 3.2.0

### Minor Changes

- added a lazy-loader form for collection and upload hooks (`hooks: () => import('./hooks.js')`) that keeps server-only hook code out of the isomorphic client bundle

### Patch Changes

- Updated dependencies
  - @byline/ui@3.2.0

## 3.1.1

### Patch Changes

- added `@byline/richtext-lexical/config` subpath for eager-light editor registration plus name-based extension toggling; fixed `availableLocales` reads to follow the configured content-locale order
- Updated dependencies
  - @byline/ui@3.1.1

## 3.1.0

### Minor Changes

- threaded the document's canonical (source-locale) `path` into the write-side collection hook contexts (`afterCreate`, `afterUpdate`, before/after `statusChange`, before/after `unpublish`, before/after `delete`) so cache-invalidation, CDN-purge, webhook, and search-reindex hooks can act on the specific document/URL

### Patch Changes

- Updated dependencies
  - @byline/ui@3.1.0

## 3.0.2

### Patch Changes

- added a Delete Locale document action and an unsaved-changes prompt before guarded document actions
  fixed the locale badge on localized fields nested in blocks, groups, and arrays
- Updated dependencies
  - @byline/ui@3.0.2

## 3.0.1

### Patch Changes

- added an active-state cue to the richtext AI toolbar button and refined toolbar icon hover/active states (**`@byline/richtext-lexical`**, **`@byline/ai`**)
- Updated dependencies
  - @byline/ui@3.0.1

## 3.0.0

### Major Changes

- added switchable default content locale (per-document `source_locale`) and `availableLocales` editorial advertising with a sidebar widget, wired end-to-end through the read/write paths plus routable content-locale frontend routing
  squashed db migrations to a single 3.0 baseline with a migration guide and standalone upgrade SQL script

### Patch Changes

- Updated dependencies
  - @byline/ui@3.0.0

## 2.7.0

### Minor Changes

- added optional `i18n.content.localeDefinitions` for configuring per-content locale metadata

### Patch Changes

- Updated dependencies
  - @byline/ui@2.7.0

## 2.6.1

### Patch Changes

- fixed **`@byline/richtext-lexical`** inline-image modal layout and auto-filled alt-text from picked media
  improved **`@byline/ui`** shimmer skeleton contrast/sizing and added a `lineHeight` control
- Updated dependencies
  - @byline/ui@2.6.1

## 2.6.0

### Minor Changes

- shipped admin interface i18n — every shell surface renders in english/french with per-user locale preference
  moved document-editor forms/fields/widgets from **`@byline/ui`** into **`@byline/admin`**

### Patch Changes

- Updated dependencies
  - @byline/ui@2.6.0
