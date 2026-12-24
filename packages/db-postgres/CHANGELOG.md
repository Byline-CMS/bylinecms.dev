# @byline/db-postgres

## 7.2.0

### Minor Changes

- package review stabilisation: hardened patch paths, stored file locations, filters, locale defaults, accessibility and hooks; added opt-in strict query validation in **`@byline/client`**
  fixed a production build that answered every request with an error (**`@byline/admin`**) and brought the **`@byline/cli`** templates level with the reference application, including the CSS layer-order plugin

### Patch Changes

- Updated dependencies
  - @byline/auth@7.2.0
  - @byline/core@7.2.0

## 7.1.3

### Patch Changes

- scoped **`@byline/richtext-lexical`** editor css so it no longer leaks into host pages, and fixed committed-hook save warnings, translated default workflow verbs and reduced-motion button ripples
- Updated dependencies
  - @byline/admin@7.1.3
  - @byline/core@7.1.3

## 7.1.2

### Patch Changes

- fixed accordion, tabs, checkbox, dropdown and alert behaviour in **`@byline/ui`** and added internal css contracts and `byline-*` hooks across 42 ui modules
- Updated dependencies
  - @byline/admin@7.1.2
  - @byline/core@7.1.2

## 7.1.1

### Patch Changes

- fixed the **`@byline/ui`** DatePicker Month/Year dropdowns opening behind the calendar popover when `--z-index-popover` is above 100
- Updated dependencies
  - @byline/admin@7.1.1
  - @byline/core@7.1.1

## 7.1.0

### Minor Changes

- added editorial block labels (**`block.setLabel`** patch, inline rename in the admin blocks field and AI assistant tree) and `defaultValue` for blocks fields

### Patch Changes

- Updated dependencies
  - @byline/admin@7.1.0
  - @byline/core@7.1.0

## 7.0.0

### Major Changes

- replaced the per-field AI plugins with one **`@byline/ai`** AI Assistant panel beside every document form, gated by a new `ai.use` ability (**breaking**: see the AI assistant upgrade notes)

### Patch Changes

- Updated dependencies [5eb7a47]
- Updated dependencies
  - @byline/admin@7.0.0
  - @byline/core@7.0.0

## 6.16.0

### Minor Changes

- eed1676: **`findOne` no longer counts every match before returning one document.** `findDocuments` accepts an optional `skipTotal` hint. A caller that sets it needs the page alone and must not rely on `total`. The PostgreSQL and MySQL adapters then skip their count query and report the page length as `total`. A custom `IDbAdapter` may ignore the hint and keep counting. The client's `findOne` sets it; `find` and every other caller still receive the full total. For the adapter query that `findOne` issues, an exact-match lookup returning one document from a 10,000-document collection, the median fell from about 15 ms to 10 ms on PostgreSQL and from about 22 ms to 12 ms on MySQL. These are local storage-harness measurements of the adapter call, not of SDK `findOne` latency.
- sped up storage list and single-document reads (**`findOne`** skips the count via a new `skipTotal` hint, collection-scoped list reads, single-statement PostgreSQL pages) and exported shared document reconstruction from **`@byline/core`**
  fixed **`@byline/cli`** MySQL setup on mysql2 3.26 by honouring `allowPublicKeyRetrieval=true` on loopback connections

### Patch Changes

- ac6cbf0: **List views and status counts number only the listed collection's versions.** `findDocuments` and `getDocumentCountsByStatus` previously read the current-version views. Those views number every version in the installation, in every collection, before applying a collection filter. Both reads now use an equivalent collection-scoped derived table, so their cost follows the listed collection rather than the whole installation. Results, totals and status counts are unchanged, and the views themselves are unchanged.
  
  Measured locally with the storage benchmark harness, with 10,200 versions across two collections:
  
  - **Listing a 200-document collection:** wall time fell from about 8 ms to 3 ms on PostgreSQL and from about 21 ms to 3 ms on MySQL.
  - **Listing a collection that holds almost every version:** on PostgreSQL this is unchanged for a plain page and faster for filter plus sort (about 53 ms to 46 ms). On MySQL it is about 25% slower for a plain page (about 25 ms to 31 ms), because MySQL's optimizer reads such a collection through its index rather than scanning the table.
- 15ff114: **List views ordered by `created_at`, `updated_at` or `order_key` now break ties by document id.** Documents that share a timestamp previously came back in whatever order the query plan produced. That order could differ between plans, or between pages of one listing, so a row could repeat or be skipped at a page boundary. `findDocuments` now appends `document_id` in the requested direction, or after the existing `created_at DESC` tiebreak for `order_key`. Rows with distinct timestamps keep their current order. Field sorts already broke ties this way.
- 60b6f59: **Sorted list views count their matches without evaluating the sort.** The `findDocuments` count query no longer includes the field-sort lateral join, which can never change the count. Results and totals are unchanged. On a 10,000-document collection sorted by a field, the count statement takes about 6 ms instead of 13 ms on PostgreSQL and about 12 ms instead of 29 ms on MySQL, measured locally with the storage benchmark harness.
- a097cdf: **PostgreSQL list views return the page and its total from one statement.** `findDocuments` now reads the total as `count(*) OVER ()` on the page query instead of running a separate count statement. It counts separately only for an empty page beyond page 1, which has no row to carry the total. Results and totals are unchanged.
  
  In a same-session comparison on a 10,000-document collection (50 samples each, measured locally with the storage benchmark harness), median call times changed as follows:
  
  - plain page: 17.2 → 13.9 ms;
  - filter plus sort: 46.0 → 27.0 ms;
  - sort only: 25.3 → 21.9 ms;
  - page 50: 17.8 → 14.1 ms.
  
  The MySQL adapter keeps its separate count. There, the window aggregate made MySQL evaluate the page's path subquery and document join for every match before `LIMIT`, which slowed plain pages.
- b325971: **The SQL adapters share one copy of document reconstruction.** `@byline/core` now exports `reconstructStoredFields`, `unionRowsToFlattenedStores` and the `StoredMetaRow` type. These are the dialect-free steps that turn a version's typed-store rows and meta rows into a document's `fields`. The PostgreSQL and MySQL adapters previously each carried an identical private copy, and both now call the shared functions. Read results are unchanged.
- Updated dependencies [eed1676]
- Updated dependencies
- Updated dependencies [b325971]
  - @byline/core@6.16.0
  - @byline/admin@6.16.0

## 6.15.0

### Minor Changes

- kept editor tabs, collapsed items, focus, scroll position and caret across saves and content-locale switches (#97, #98)

### Patch Changes

- Updated dependencies [e038f1b]
- Updated dependencies
  - @byline/admin@6.15.0
  - @byline/core@6.15.0

## 6.14.1

### Patch Changes

- fixed **`@byline/db-postgres`** storage status flagging restored databases whose varchar check constraints PostgreSQL re-parsed during dump and restore
- Updated dependencies
  - @byline/admin@6.14.1
  - @byline/core@6.14.1

## 6.14.0

### Minor Changes

- added adapter-owned core storage migrations with journaled `byline storage status`, `adopt` and `migrate` commands for **`@byline/db-postgres`** and **`@byline/db-mysql`**, replacing the cli baseline squash

### Patch Changes

- Updated dependencies
  - @byline/admin@6.14.0
  - @byline/core@6.14.0

## 6.13.4

### Patch Changes

- fixed relation-summary tiles losing item-view fields such as media thumbnails, and list views ignoring `defaultSort`, when a server had not yet loaded the admin config
- Updated dependencies
  - @byline/admin@6.13.4
  - @byline/core@6.13.4

## 6.13.3

### Patch Changes

- cfdf261: Changing a field's `localized` flag now preserves readable content and converts stored values on the next single-locale save. Newly localized fields retain their old shared value in other existing locales; newly shared fields use the document's source-locale value. Field filters and sorts follow the current declaration, and conversion saves preserve array and block item translations by `_id`.
- fixed toggling a field's `localized` flag (reads convert old rows, saves repair them) and preserved translations by item `_id` across structural single-locale saves
- 86b0ec4: Reject duplicate array and block item IDs within each container on ordinary content writes. Field validation identifies the container and conflicting item positions. IDs may repeat in separate containers; missing IDs retain positional matching, and historical restore keeps its validation exemption.
  
  Explain blocked saves when stored content cannot be reconstructed during a collection mutation read or an all-locale merge. This includes collection value-only saves and damaged singletons that can still be opened for editing. The lifecycle returns a structured repair-required validation error; the admin editor asks for a compatible schema or content migration and retains unsaved edits. Reconstruction diagnostics stay on the server, and unrelated database failures retain their original classification. The strict save behavior is unchanged.
- Updated dependencies [cfdf261]
- Updated dependencies
- Updated dependencies [eb5ba70]
- Updated dependencies [86b0ec4]
  - @byline/core@6.13.3
  - @byline/admin@6.13.3

## 6.13.2

### Patch Changes

- fixed **`@byline/cli`** `byline init` overwriting customized vite settings or crashing when updating them, and reported merges that still need hand edits as manual
- Updated dependencies
  - @byline/admin@6.13.2
  - @byline/core@6.13.2

## 6.13.1

### Patch Changes

- fixed thrown server-function responses reaching the client as 200 under nitro 3 release candidates by disabling srvx fastresponse in **`@byline/host-tanstack-start`** hosts, and pinned nitro 3.0.261029-rc in **`@byline/cli`**
- Updated dependencies
  - @byline/admin@6.13.1
  - @byline/core@6.13.1

## 6.13.0

### Minor Changes

- added provisional extraction provider contracts, verified source reads and the new **`@byline/extraction-conformance`** kit

### Patch Changes

- Updated dependencies [5ae6b48]
- Updated dependencies
  - @byline/core@6.13.0
  - @byline/admin@6.13.0

## 6.12.1

### Patch Changes

- fixed **`@byline/host-tanstack-start`** analytics navigation events to report the public URL under router rewrites, and updated dependencies including lexical 0.53
- Updated dependencies
  - @byline/admin@6.12.1
  - @byline/core@6.12.1

## 6.12.0

### Minor Changes

- recorded stored-file content identity (SHA-256 `fileHash` and storage validators) with bound storage reads and an idempotent backfill, and fixed **`@byline/ai`** structured generation on Claude Opus 5.5 and Sonnet 5.5
- 242346c: Record stored-file content identity (#85). Every upload now sets
  `StoredFileValue.fileHash` to the SHA-256 (lower-case hex) of the stored bytes,
  computed in the same pass that hands them to the storage provider, and
  `StoredFileValue.storageValidator` (`{ kind, value }`) to the provider's
  validator for the stored version: `local-stat` for `@byline/storage-local`, and
  `s3-version` or a strong `s3-etag` for `@byline/storage-s3`. The two are never
  compared with each other. Unknown identity is absent, never `null` or `''`, and
  the write schema rejects a malformed `fileHash`.
  
  `IStorageProvider` gains optional `download` and `head`. `download` is a bound
  read that returns the bytes with the validator of exactly those bytes, and its
  fail-closed `expect` precondition rejects with the new `ERR_STORAGE_PRECONDITION`
  (`changed`, `unsupported-kind`, `unestablishable`, `missing`). Both built-in
  providers implement them. `@byline/storage-local` now writes and moves files
  atomically (a new file renamed into place), so an open reader never sees mixed
  bytes. `@byline/storage-s3` never treats a `"null"` version id or a weak ETag as
  a validator.
  
  The new server-only entry `@byline/core/stored-files` exports `hashStream`,
  `uploadWithContentHash` and `backfillStoredFileIdentity`, which fills identity
  for existing files (or, with `mode: 'verify'`, re-hashes and reports without
  writing), optionally for one collection. Both database adapters add the
  `storage_validator_kind` / `storage_validator_value` columns and optional
  `storedFiles` maintenance primitives on `IDbAdapter`.
  
  To adopt:
  
  1. **Apply the database upgrade script** before starting the updated
     application. Take it from this release's Git tag:
     `packages/db-postgres/sql/0015_add-stored-file-validator.sql` for PostgreSQL,
     or `packages/db-mysql/sql/0010_add-stored-file-validator.sql` for MySQL.
     Apply any earlier scripts you have not yet applied first, in filename order.
     Both scripts are additive and safe to re-run. New installations created with
     `byline init` use the updated baseline and need no script.
  2. **Check any existing hashes.** If your application wrote `fileHash` itself,
     confirm every value is 64 lower-case hexadecimal characters before saving
     documents. Otherwise the stricter schema rejects the save. On PostgreSQL:
     `SELECT count(*) FROM byline_store_file WHERE file_hash IS NOT NULL AND file_hash !~ '^[0-9a-f]{64}$'`
     must return 0.
  3. **Backfill existing files** with `backfillStoredFileIdentity`, or copy the
     reference script `apps/webapp/byline/scripts/backfill-file-identity.ts`: run
     it with `--dry-run`, then for real, once per storage provider you have used.
     It hashes the bytes present now and never overwrites a recorded hash.
  4. **Custom storage providers** keep working unchanged, and new uploads through
     them still record `fileHash`. Each optional capability adds one thing:
     `download` enables bound reads and the backfill; `head` enables cheap change
     probes; returning `storageValidator` from `upload` and `move` records the
     stored version at those operations. The private `@byline/storage-conformance`
     suite in the repository checks providers that implement `download` and
     `head`.

### Patch Changes

- b858dc1: Fix image variants being dropped from versions created by deleting a content
  locale (`deleteDocumentLocale`) or re-anchoring a document (`reAnchorDocument`)
  on PostgreSQL. The adapter's hand-written version-copy statements listed the
  file columns without `variants`, so the new version's image fields lost their
  generated variants. The copies now carry `variants`. MySQL was not affected.
- Updated dependencies
- Updated dependencies [242346c]
  - @byline/admin@6.12.0
  - @byline/core@6.12.0

## 6.11.0

### Minor Changes

- enforced the css layer contract across **`@byline/ui`** and the cms, reserving a host `overrides` layer below tailwind utilities and adding **`@byline/ui/css-layers`**

### Patch Changes

- Updated dependencies [4bb2631]
- Updated dependencies
  - @byline/admin@6.11.0
  - @byline/core@6.11.0

## 6.10.1

### Patch Changes

- fixed `where` operator objects silently applying only their first operator — every operator now applies (ANDed), and empty or unknown operators throw `ERR_VALIDATION`
- Updated dependencies
- Updated dependencies [789bedf]
  - @byline/admin@6.10.1
  - @byline/core@6.10.1

## 6.10.0

### Minor Changes

- added integer range facets (`rangeFacets`) and the advertise-only `structuredFilters` capability to the search contract; updated dependencies

### Patch Changes

- Updated dependencies [824c407]
- Updated dependencies
  - @byline/core@6.10.0
  - @byline/admin@6.10.0

## 6.9.0

### Minor Changes

- added _unavailableBlocks read warnings for removed block types (content writes now drop them) and copy/download json in the api view; renamed admin config slug to path

### Patch Changes

- Updated dependencies
  - @byline/admin@6.9.0
  - @byline/core@6.9.0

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
  - @byline/core@6.8.0
  - @byline/admin@6.8.0

## 6.7.2

### Patch Changes

- updated dependencies across the workspace, including TanStack Start 1.169
- Updated dependencies
  - @byline/admin@6.7.2
  - @byline/core@6.7.2

## 6.7.1

### Patch Changes

- fixed **`@byline/client`** public searches returning a page-local `total` and dropping provider facets, a 6.7.0 regression that broke search pagination and facet counts
- Updated dependencies
  - @byline/admin@6.7.1
  - @byline/core@6.7.1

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

- Updated dependencies [0760276]
  - @byline/core@6.7.0
  - @byline/admin@6.7.0

## 6.6.0

### Minor Changes

- fixed **`@byline/cli`** rejecting apps that were not on the very latest release, and clarified the database login prompt during setup
  updated the starter templates to the `position` block option and a typed block registry

### Patch Changes

- Updated dependencies
  - @byline/admin@6.6.0
  - @byline/core@6.6.0

## 6.5.0

### Minor Changes

- added optional click-through links to inline images in **`@byline/richtext-lexical`**, targeting a Byline document or an arbitrary url, with the document target refreshed on save and read and its anchor dropped rather than broken when that target goes away
  migrated to the Lexical 0.51 code and serialization apis, and made the password reveal toggle keyboard accessible across every admin password field

### Patch Changes

- Updated dependencies
  - @byline/admin@6.5.0
  - @byline/core@6.5.0

## 6.4.0

### Minor Changes

- enforced the declared field contract on every content save and required publication abilities for a non-default initial status, with version restore exempt so historical content stays recoverable
  fixed stale asynchronous field hooks, repeated uploads after a partial failure, missed form subscriptions and inconsistent read-only presentation in the editor

### Patch Changes

- Updated dependencies [0759244]
- Updated dependencies
  - @byline/core@6.4.0
  - @byline/admin@6.4.0

## 6.3.0

### Minor Changes

- added a relation-picker create link and explicit refresh, with host-supplied create-affordance capabilities on field services
  scoped form and field DOM ids per form instance, fixing id collisions and submit leakage from portalled child forms

### Patch Changes

- Updated dependencies
  - @byline/admin@6.3.0
  - @byline/core@6.3.0

## 6.2.1

### Patch Changes

- extracted **`@byline/admin`**'s form submission, layout and page chrome out of FormContent
  widened save re-entry protection to cover validation through submission
- Updated dependencies
  - @byline/admin@6.2.1
  - @byline/core@6.2.1

## 6.2.0

### Minor Changes

- made the admin tab strip overflow-aware, with horizontal scrolling, drag-to-scroll on desktop and an all-tabs menu when tabs exceed the column
  closed the tablist accessibility gaps: roving tabindex, arrow/Home/End traversal and aria-controls panel wiring

### Patch Changes

- Updated dependencies
- Updated dependencies [c035938]
- Updated dependencies [b07fdec]
  - @byline/admin@6.2.0
  - @byline/core@6.2.0

## 6.1.0

### Minor Changes

- added `CollectionAdminConfig.lockPath` — a collection can declare its document paths managed, rendering the admin path widget read-only in both create and edit mode

### Patch Changes

- Updated dependencies
  - @byline/admin@6.1.0
  - @byline/core@6.1.0

## 6.0.3

### Patch Changes

- fixed admin list sort direction in **`@byline/host-tanstack-start`** when the host router preserves URL search values as strings — `desc=false` now reads as ascending in collection, admin-user, and version-history lists
- Updated dependencies
  - @byline/admin@6.0.3
  - @byline/core@6.0.3

## 6.0.2

### Patch Changes

- fixed field-level list sort direction on tied and empty values in **`@byline/db-postgres`** and **`@byline/db-mysql`**
  added an analytics timeseries hover card and a sticky per-user dashboard period
- Updated dependencies
  - @byline/admin@6.0.2
  - @byline/core@6.0.2

## 6.0.1

### Patch Changes

- **`@byline/ui`** stopped publishing the `development` export condition, which pointed consumers at TypeScript source inside `node_modules`
- Updated dependencies
  - @byline/admin@6.0.1
  - @byline/core@6.0.1

## 6.0.0

### Major Changes

- **`@byline/richtext-lexical`** made a field's resolved editor decide which structures it accepts, adapting stored content on load
  **`@byline/search-postgres`** repaired installations left without the search index metadata table

### Patch Changes

- Updated dependencies
  - @byline/admin@6.0.0
  - @byline/core@6.0.0

## 5.2.0

### Minor Changes

- refreshed **`@byline/ai`**'s curated provider model lists to the current text-handling generations — each provider now offers a flagship, balanced, and low-cost option, with new defaults
  
  fixed the release publish script so a failed `npm publish` propagates out instead of reporting success

### Patch Changes

- Updated dependencies
  - @byline/admin@5.2.0
  - @byline/core@5.2.0

## 5.1.4

### Patch Changes

- **`@byline/admin`** capped analytics dashboard cards at ten rows with a paged view-all dialog and localised country names
- Updated dependencies
  - @byline/admin@5.1.4
  - @byline/core@5.1.4

## 5.1.3

### Patch Changes

- **`@byline/host-tanstack-start`** renewed expired admin sessions in place on admin navigation and recovered the public admin bar and preview mode after access expiry
  replaced the sign-in session check text with a spinner and styled its error states
- Updated dependencies
  - @byline/admin@5.1.3
  - @byline/core@5.1.3

## 5.1.2

### Patch Changes

- Fixed **`@byline/db-postgres`**, **`@byline/analytics-postgres`** and **`@byline/search-postgres`** publishing `pg` types in their public declarations while `@types/pg` was only a devDependency, which left consumers with an untyped `pool` and implicit-any errors in their own code.
- Updated dependencies
  - @byline/admin@5.1.2
  - @byline/core@5.1.2

## 5.1.1

### Patch Changes

- Styled and translated the account-mismatch session interstitial in **`@byline/host-tanstack-start`** — it now renders a centred card using the admin's own typography and colour tokens, with UI Kit buttons, across all eight admin locales.
- Updated dependencies
  - @byline/admin@5.1.1
  - @byline/core@5.1.1

## 5.1.0

### Minor Changes

- 4d02070: Require pre-verification protection for TanStack password sign-in. Existing installations must configure it before deploying this release; missing protection fails closed with HTTP 503. Custom admin stores must implement `signInRateLimits` and custom limiters must implement capacity acquisition as well as counter admission.
  
  Upgrade in this order:
  
  1. Apply `packages/db-postgres/sql/0011_add-sign-in-rate-limits.sql` or `packages/db-mysql/sql/0006_add-sign-in-rate-limits.sql` to the production database. The Postgres script includes the deployment ownership guard.
  2. Register `passwordSignInMiddleware` after CSRF middleware in `src/start.ts`. Configure `ServerConfig.passwordSignIn` with a process-singleton `createPasswordSignInLimiter(adminStore.signInRateLimits, signingSecret)` and an explicitly trusted client-IP resolver. Proxy header mode accepts a single overwritten address, never an address list or fallback chain.
  3. Register the returned limiter's `cleanupTask` in `recurringTasks` and start `startBylineScheduler(core)` from the host server entry, or arrange external `runDueTasks(core)` execution. Boot rejects missing required cleanup-task registration; it cannot prove that the runner is executing. Verify task health after deployment. Config imports remain inert.
  4. Wire limiter `onEvent` monitoring, verify proxy resolution, keep the HMAC secret consistent across instances, and deploy the application. See the password sign-in protection section in `docs/07-auth-and-security/01-authn-authz.md` for capacity defaults and distributed-guessing tradeoffs.
  
  The release maintainer must squash development Drizzle migrations, repair development journals, synchronize CLI migration baselines, and rerun baseline checks before publishing. Incremental Drizzle scripts are not production SQL release scripts.
  
  Counter and event identifiers now use domain-separated HMAC-SHA-256. Reusing the JWT installation secret is supported. Changing the secret resets live budgets and event correlation; existing rows expire normally. The per-process capacity ceiling is approximately 600 operations/minute (2,400 across four processes), subject to hashing and database latency.
  
  Native session revocation adds account and refresh `session_version` columns and the access JWT `sv` claim. Stop every old instance, apply PostgreSQL `0012_add-session-generations.sql` or MySQL `0007_add-session-generations.sql`, then restart all instances together. Existing access and refresh credentials require fresh sign-in. Password changes/resets and disablement atomically invalidate native sessions; re-enable never revives them. Custom admin stores must implement the transactional `withSessionLock` contract and mutation revocation, and custom identity providers remain responsible for their own sessions. The coordinated renewal and login-identity boundary below complete the implementation scope; combined R2/R3 review is approved.
  
  **Approved residual:** strict replay still revokes the winning successor if a refresh contest escapes coordination. The host now coordinates ordinary parallel requests, and the user accepted fresh sign-in for residual contests. Combined R2/R3 review is approved; ship the generation and login protocol changes together. Refresh issuance requires explicit `session_version` input; missing or malformed input throws at runtime.
  
  JWT sessions now carry a stable native login identity (`sid`). Access verification checks account generation and login validity; logout and replay revoke that login immediately without traversing refresh chains. Ordinary requests no longer rotate credentials. The host uses explicit coordinated renewal, checks expected login identity before business handlers, and requires acknowledgement when the active login changes. Logout failures are reported rather than silently treated as success.
  
  Combined-release cutover: apply both generation and login-state migrations during one stopped-instance upgrade and require fresh sign-in once. Legacy credentials missing `sv` or `sid` fail closed; there are not two user-facing upgrades. Sliding refresh expiry and persistent sign-in survive normal browser restarts. No absolute monthly lifetime is introduced.
  
  Custom session providers must return a stable `sessionId` from issuance and verification, accept observed access/refresh credentials through `RevokeSessionArgs`, honor expected identity during renewal/logout, and distinguish access expiry from other errors. Hosts must register `sessionRequestMiddleware` after CSRF protection. Native login persistence stays behind the provider interface. Combined R2/R3 review is approved. Release still requires migration-baseline synchronization, final build/gates, downstream review, and the coordinated cutover.

### Patch Changes

- Updated dependencies [4d02070]
  - @byline/admin@5.1.0
  - @byline/core@5.1.0

## 5.0.0

### Major Changes

- f8ece18: Require document-wide optimistic-concurrency observations for every existing-document mutation. Editable SDK reads now return a document revision, successful mutations return the next revision, and stale or missing observations fail closed across core, both database providers, the SDK, and the TanStack host.
  
  The admin editor retains unsaved work after a conflict, blocks further mutations, and requires an explicit reload-and-discard action. Metadata and structural changes participate in the same revision contract, and affected scheduled publications require reconfirmation.
  
  Existing PostgreSQL and MySQL installations must use the provider-specific fenced cutover runbooks and numbered native SQL upgrades before starting the new packages. Rolling mixed-version writers and rollback to an old writer after reopening writes are unsupported. The CLI includes synchronized fresh-install baselines for new databases; package installation does not update copied maintenance scripts in an existing application.

### Patch Changes

- Updated dependencies [f8ece18]
  - @byline/admin@5.0.0
  - @byline/core@5.0.0

## 4.19.0

### Minor Changes

- ff1c416: Reject stale `previousVersionId` values with `ERR_CONFLICT`, and require the current parent for locale-scoped writes to existing versioned documents instead of silently carrying other locales forward from the wrong version.

### Patch Changes

- Updated dependencies [ff1c416]
- Updated dependencies [ff1c416]
- Updated dependencies [77e5ace]
  - @byline/core@4.19.0
  - @byline/admin@4.19.0

## 4.18.0

### Minor Changes

- Added provider-neutral field-scoped full-text search queries with client pass-through
  
  Fixed the admin list pager so page changes scroll back to the top

### Patch Changes

- Updated dependencies
  - @byline/admin@4.18.0
  - @byline/core@4.18.0

## 4.17.0

### Minor Changes

- added singleton document resources — a single named document slot with its own schema, lifecycle, typed client handle, and admin editor
  fixed dirty-state loss on failed form saves and corrected restore confirmation copy for single-status workflows

### Patch Changes

- Updated dependencies
  - @byline/admin@4.17.0
  - @byline/core@4.17.0

## 4.16.0

### Minor Changes

- Analytics

### Patch Changes

- Updated dependencies
- Updated dependencies [4b94573]
  - @byline/admin@4.16.0
  - @byline/core@4.16.0

## 4.15.0

### Minor Changes

- added scheduled publication — arm, suspend on edit, re-confirm, and an operational admin queue — driven by a new in-process recurring-task scheduler
  added the MySQL scheduler adapter so both canonical adapters pass the shared conformance suite unchanged

### Patch Changes

- Updated dependencies
  - @byline/admin@4.15.0
  - @byline/core@4.15.0

## 4.14.1

### Patch Changes

- fixed the admin dashboard showing a zero total for collections with stats turned off, and pinned the admin menu drawer so it stays in view while the admin area scrolls
- Updated dependencies
  - @byline/admin@4.14.1
  - @byline/core@4.14.1

## 4.14.0

### Minor Changes

- added admin dashboard collection groups — an ordered `AdminConfig.collectionGroups` registry that collections join by key via `CollectionAdminConfig.group`, boot-validated and additive (omit it and the dashboard is unchanged)
  fixed the dashboard showing collections the administrator cannot read, which previously rendered every status tile as zero and was indistinguishable from an empty collection

### Patch Changes

- Updated dependencies
  - @byline/admin@4.14.0
  - @byline/core@4.14.0

## 4.13.1

### Patch Changes

- fixed **`@byline/richtext-lexical`** inline-image previews serving a stale URL in the editor after an upload was re-keyed or regenerated
- Updated dependencies
  - @byline/admin@4.13.1
  - @byline/core@4.13.1

## 4.13.0

### Minor Changes

- added a bundled Thai (`th`) admin interface locale to **`@byline/i18n`**
  fixed the admin route progress bar against TanStack Router's removal of `isTransitioning`

### Patch Changes

- Updated dependencies
  - @byline/admin@4.13.0
  - @byline/core@4.13.0

## 4.12.0

### Patch Changes

- Updated dependencies [ae500fb]
- Updated dependencies [1a1c2d0]
- Updated dependencies [7df2278]
- Updated dependencies [c6ee4b5]
  - @byline/admin@4.12.0
  - @byline/core@4.12.0

## 4.11.2

### Patch Changes

- fixed **`@byline/richtext-lexical`** and **`@byline/ai`** command payload types for lexical 0.49, including an inline-image enter handler that could throw on IME input

  **`@byline/cli`** wire prompt now names the vite.config.ts backup file

- Updated dependencies
  - @byline/admin@4.11.2
  - @byline/core@4.11.2

## 4.11.1

### Patch Changes

- replaced classnames with clsx across all packages, fixing a cold-start vite optimizer error that broke admin modules in cli-installed apps
- Updated dependencies
  - @byline/admin@4.11.1
  - @byline/core@4.11.1

## 4.11.0

### Minor Changes

- released document paths on soft delete so a new document can claim a deleted document's path, enforced live-only in **`@byline/db-postgres`** and **`@byline/db-mysql`**
  soft delete now retains uploaded sources and generated variants; existing installations must apply the numbered native `sql/` upgrade script for their provider
- 540b06f: Released document paths when a document is soft-deleted while retaining the
  path value for history and explicit restoration. PostgreSQL and MySQL now
  enforce path uniqueness only among live documents, filter path lookup to live
  rows, and restore every version and retained path atomically. Existing
  installations must apply
  `packages/db-postgres/sql/0006_soft_delete_path_liveness.sql` or
  `packages/db-mysql/sql/0001_soft_delete_path_liveness.sql`; the squashed
  Drizzle and CLI baselines are for fresh installations, not upgrades.

  Lifecycle `ERR_PATH_CONFLICT` messages now identify the attempted operation and
  state that a live document owns the requested path. Update operations report
  the document's source locale rather than the configured default locale. The
  error code and public details shape are unchanged.

  Soft delete now retains field rows, uploaded sources, and persisted generated
  variants. Source and variant paths are immutable historical references that can
  be shared by versions or duplicated documents, so deletion no longer infers
  ownership or removes objects from storage. `storageCleanup` was removed from
  the public delete side-effect phase union; only `afterTreeChange` and
  `afterDelete` remain. No supported purge or reference-safe reclamation
  operation exists yet. [Issue
  #72](https://github.com/Byline-CMS/bylinecms.dev/issues/72) tracks generation
  recipes, provider-neutral source reads, shared-reference analysis,
  regeneration, and eventual cleanup.

  `IDocumentCommands` now requires
  `restoreSoftDeletedDocument({ document_id })`. Both built-in adapters implement
  it. Out-of-tree `IDbAdapter` implementations must add the command and atomically
  reactivate every version and path row, allowing live-path conflicts to roll the
  operation back. The storage primitive does not reconstruct tree placement or
  search/cache projections.

  Existing-document version writes now take a row-scoped document lock before
  checking liveness. Concurrent saves to the same document serialize with each
  other and with soft-delete/un-delete, while writes to unrelated documents
  remain concurrent. A fully deleted document cannot gain a live version except
  through whole-document un-delete.

### Patch Changes

- Updated dependencies
- Updated dependencies [540b06f]
  - @byline/admin@4.11.0
  - @byline/core@4.11.0

## 4.10.2

### Patch Changes

- fixed a fresh install failing to hydrate: use-sync-external-store is now installed as a host dependency, and `@byline/i18n/react` is pre-bundled so one <I18nProvider> instance serves the whole admin
  fixed `byline init` reporting an already-merged `vite.config.ts` as complete instead of bringing Byline-owned settings up to date
- Updated dependencies
  - @byline/admin@4.10.2
  - @byline/core@4.10.2

## 4.10.1

### Patch Changes

- fixed `byline init` leaving a fresh TanStack Start app unable to boot, by merging Byline's required Vite settings into an existing `vite.config.ts`
  fixed scaffolded seed and import scripts hanging instead of exiting once their work committed
- Updated dependencies
  - @byline/admin@4.10.1
  - @byline/core@4.10.1

## 4.10.0

### Minor Changes

- added MySQL as a first-class `byline init` / `byline setup` database choice, with per-adapter squashed baselines refused on any occupied database
  pinned `@byline/db-*` exactly to the CLI release carrying its baseline

### Patch Changes

- Updated dependencies
  - @byline/admin@4.10.0
  - @byline/core@4.10.0

## 4.9.0

### Minor Changes

- added portable multilingual search analysis with built-in PostgreSQL and MySQL full-text providers, shared provider conformance, and original-text highlighted snippets
  hardened query analysis against quadratic identifier scanning and preserved SKU/version constituent recall

### Patch Changes

- Updated dependencies
- Updated dependencies [635c16a]
- Updated dependencies [78726f3]
  - @byline/admin@4.9.0
  - @byline/core@4.9.0

## 4.8.0

### Minor Changes

- 06ac2db: Added `@byline/db-mysql`, Byline's second database adapter — **published as preliminary,
  not as fully supported MySQL support.** The storage layer is complete and proven: it
  passes the entire shared `@byline/db-conformance` behavioural suite, the same suite
  `@byline/db-postgres` passes, with identical results. What is missing is the surrounding
  ecosystem, and one gap needs stating plainly because it fails at boot rather than
  degrading quietly: **there is no MySQL search provider**, and `initBylineCore()` throws
  when a collection declares a `search` block with no provider registered. Byline's own
  reference application opts five collections into search, so a MySQL installation copying
  it will not start until a no-op provider is registered — `packages/db-mysql/README.md`
  gives the snippet. `byline init` also does not yet scaffold MySQL, and CI pins the 8.0
  engine floor so nothing exercises 9.x automatically. Treat this release as suitable for
  evaluation, prototypes, and installations that do not need search.

  `mysqlAdapter()` implements
  the same `IDbAdapter` contract as `@byline/db-postgres` over MySQL 8.0.14+ (InnoDB only;
  the boot check rejects older servers and MariaDB) and passes the same shared
  `@byline/db-conformance` suite the Postgres adapter runs, so document storage, versioning,
  patches, workflow, populate, and admin auth behave identically regardless of which
  database is configured. See `packages/db-mysql/README.md` for install steps, the engine
  floor, and the documented differences from the Postgres adapter.

  **BREAKING (`@byline/db-postgres`):** `date` and `datetime` field values now arrive as
  `Date` objects instead of raw driver strings. `date` values are anchored to **UTC
  midnight** for their calendar day; `datetime` values carry the full instant; `time`
  values are unchanged and remain a string. This was previously undocumented raw driver
  output — `packages/core/src/storage/storage-row-types.ts` already typed both columns as
  `Date | string`, so code written to handle either shape is unaffected. Check any code
  that reads a `date` or `datetime` field value and calls a string method on it (`.slice()`,
  `.split()`, a regex) or hands it to a date-parsing library expecting a string — that code
  now receives a `Date` and must be updated to use `Date` methods (or call `.toISOString()`
  itself) instead. This is a `minor`, not a `major`, release: every publishable `@byline/*`
  package is versioned in one lockstep group, and this change does not warrant taking all
  sixteen packages to 5.0.0.

### Patch Changes

- 7211479: Added a code-based `classifyError` adapter seam (`IDbAdapter.classifyError`, `DbErrorCodes`, `DbErrorClassification`) so `@byline/core` maps database failures to domain errors without inspecting driver-specific error anatomy. `rethrowPathConflict` now delegates to it; `@byline/db-postgres` implements the classifier by moving its existing `23505` + cause-walk detection behind the seam (behaviour unchanged). This is the error-side analogue of the storage `normalizeRow` seam and unblocks a second database adapter.
- 80b78be: `db_init.sh` now percent-decodes the user and password in `BYLINE_DB_POSTGRES_CONNECTION_STRING`, matching what node-postgres itself does when it parses the same string. Previously the script's URL parser split the connection string without decoding, so a password written `pa%40ss` created the database role with the literal `pa%40ss` while the adapter connected as `pa@ss` — an access-denied failure with nothing pointing at the cause.

  The script now also rejects a malformed percent-escape (a `%` not followed by two hex digits) with a clear message rather than passing it through. This is stricter than before: a connection string whose password contains a raw, un-encoded `%` — which RFC 3986 requires be written `%25` — is refused by `db_init.sh` where it was previously accepted. Such a string was already failing on the adapter side, where node-postgres throws `URIError: URI malformed` on the same input.

  Connection strings containing no percent-encoding are unaffected.

- Updated dependencies [7211479]
  - @byline/core@4.8.0
  - @byline/admin@4.8.0

## 4.7.0

### Patch Changes

- f91732b: Moved the dialect-independent storage machinery — `flattenFieldSetData`, `restoreFieldSetData`, `resolveStoreTypes`, the `UnifiedFieldValue` / `FlattenedFieldValue` row types, and the store-column manifest data (`storeColumnManifest`, `storeTableNames`) — from `@byline/db-postgres` into `@byline/core`, so a future `IDbAdapter` implementation can consume the same flatten/reconstruct pipeline and column manifest without depending on the Postgres adapter. `@byline/db-postgres` keeps its own SQL generation (`storeSelectList`, `pgNullCast`) and adds a `normalizeRow` seam at the UNION-row ingestion site. `UnionRowValue` is now a deprecated alias of `UnifiedFieldValue` (its `file_size` type widened to `number | string | null`, matching what the driver actually returns for BIGINT).

  Extracted the Postgres integration test suite that exercises this machinery into a new private, adapter-agnostic conformance suite (`@byline/db-conformance`, not published) that any `IDbAdapter` can run against its own test database. `@byline/db-postgres` now runs that suite via `tests/conformance.integration.test.ts`; no test coverage was dropped or weakened.

  Fixed a race in `ensureCounterGroup`: concurrent processes creating the same brand-new counter sequence could hit Postgres's `CREATE SEQUENCE IF NOT EXISTS` raising a duplicate-object error (SQLSTATE 23505); the adapter now absorbs that specific error instead of surfacing it as a failure.

- Updated dependencies [f91732b]
  - @byline/core@4.7.0
  - @byline/admin@4.7.0

## 4.6.2

### Patch Changes

- fixed the collection editor losing its return-to-list page and filters across the preview round-trip (**`@byline/host-tanstack-start`**)
  hardened the admin-preferences migration to reassign table ownership to the app role (**`@byline/db-postgres`**)
- Updated dependencies
  - @byline/admin@4.6.2
  - @byline/auth@4.6.2
  - @byline/core@4.6.2

## 4.6.1

### Patch Changes

- squashed the drizzle migration series into a single baseline migration and synced the `@byline/cli` scaffold template so fresh installs provision the `byline_admin_user_preferences` table
- Updated dependencies
  - @byline/admin@4.6.1
  - @byline/auth@4.6.1
  - @byline/core@4.6.1

## 4.6.0

### Minor Changes

- added per-user list-view preferences (page-size + sort persistence) and return-to-list editor state, backed by a new `byline_admin_user_preferences` table and admin-preferences module

### Patch Changes

- Updated dependencies
  - @byline/admin@4.6.0
  - @byline/auth@4.6.0
  - @byline/core@4.6.0

## 4.5.0

### Minor Changes

- added ComboButton menu icons, MarkdownIcon, and a dropdown anchor prop to `@byline/ui`
  fixed modal overlay-click dismissal and nested-heading anchor id derivation

### Patch Changes

- Updated dependencies
  - @byline/admin@4.5.0
  - @byline/auth@4.5.0
  - @byline/core@4.5.0

## 4.4.1

### Patch Changes

- fixed admin form paths losing their target after a block or array reorder — items are now addressed by stable id, so edits, conditions and deferred uploads follow their own item. **`FieldHookContext.path`** and hook `setFieldValue` paths now use `[id=…]` selectors instead of positional indices

  tightened field path validation in **`@byline/core`** — bracket characters are rejected in field and block names, and a malformed path is reported as malformed rather than as a wrong-dialect index

- Updated dependencies
  - @byline/admin@4.4.1
  - @byline/auth@4.4.1
  - @byline/core@4.4.1

## 4.4.0

### Minor Changes

- fixed upload fields declared inside blocks — **`@byline/admin`** now renders the drop zone and resolves `upload.context` against the addressed block
  added a shared field path grammar in **`@byline/core`**; boot now rejects unresolvable `search` config names and malformed patch paths

### Patch Changes

- Updated dependencies
  - @byline/admin@4.4.0
  - @byline/auth@4.4.0
  - @byline/core@4.4.0

## 4.3.0

### Minor Changes

- arrays inside blocks are now fully editable and drag-sortable, and dotted schema-path keys let field admin overrides reach nested declarations (`faq.answer`);
  fixed patch aliasing that duplicated array items added inside a just-added block, and array items now validate against their child field schemas

### Patch Changes

- Updated dependencies
  - @byline/admin@4.3.0
  - @byline/auth@4.3.0
  - @byline/core@4.3.0

## 4.2.0

### Minor Changes

- added per-block admin config (`defineBlockAdmin`) and a dedicated `code` field with a CodeMirror 6 admin widget
  added `upload.location` storage scoping, friendly upload keys with a configurable filename slugifier, and `itemViewSort` for relation pickers

### Patch Changes

- Updated dependencies [d169052]
- Updated dependencies [5993060]
- Updated dependencies
- Updated dependencies [5993060]
  - @byline/core@4.2.0
  - @byline/admin@4.2.0
  - @byline/auth@4.2.0

## 4.1.0

### Minor Changes

- moved the typed server clients to `@byline/client/server` (Register declaration merge, `HostRequestBridge` seam in core) and app collection types to the new `@byline/generated-types` stub — codegen format 2, app-local `clients.server.ts` shim removed

### Patch Changes

- Updated dependencies
  - @byline/admin@4.1.0
  - @byline/auth@4.1.0
  - @byline/core@4.1.0

## 4.0.0

### Major Changes

- introduced a host-agnostic `ServerConfig.hooks` registry (server-only lifecycle/upload hooks leave portable schemas) and hardened read-authorization, tree, delete, and routing boundaries
  made the mandatory `IDbAdapter` transaction/audit contract, resolved `routes.signIn`, and request-stable `RequestContext` factories the v4 baseline

### Patch Changes

- Updated dependencies
  - @byline/admin@4.0.0
  - @byline/auth@4.0.0
  - @byline/core@4.0.0

## 3.21.0

### Minor Changes

- added **`@byline/client`** collection-type inference and a **`@byline/core`** deterministic type emitter for generating application collection types
  fixed hasMany relation, decimal, and file-size field-data types and canonicalized numeric writes across **`@byline/core`** / **`@byline/db-postgres`**

### Patch Changes

- Updated dependencies
  - @byline/admin@3.21.0
  - @byline/auth@3.21.0
  - @byline/core@3.21.0

## 3.20.4

### Patch Changes

- added `listSearch` schema key, decoupling admin list-view search from `search.body`
- Updated dependencies
  - @byline/admin@3.20.4
  - @byline/auth@3.20.4
  - @byline/core@3.20.4

## 3.20.3

### Patch Changes

- added configurable `defaultSort` for collection list views in **`@byline/admin`** and default padding for combo-button items in **`@byline/ui`**
- Updated dependencies
  - @byline/admin@3.20.3
  - @byline/auth@3.20.3
  - @byline/core@3.20.3

## 3.20.2

### Patch Changes

- added a rounded frame + below-frame help text to **`@byline/admin`** relation fields, and fixed **`@byline/richtext-lexical`** settings forwarding resurrecting a removed InlineImageExtension
- Updated dependencies
  - @byline/admin@3.20.2
  - @byline/auth@3.20.2
  - @byline/core@3.20.2

## 3.20.1

### Patch Changes

- fixed **`@byline/richtext-lexical`** merging field-level `editorConfig` over the registered editor config
- Updated dependencies
  - @byline/admin@3.20.1
  - @byline/auth@3.20.1
  - @byline/core@3.20.1

## 3.20.0

### Minor Changes

- added virtual fields — hooks-visible computed values that are never persisted to storage
  fixed array item removal silently no-opping so removed items reappeared on save

### Patch Changes

- Updated dependencies
  - @byline/admin@3.20.0
  - @byline/auth@3.20.0
  - @byline/core@3.20.0

## 3.19.0

### Minor Changes

- added full hook control over upload storage keys, upload context, and storage move/exists, plus scoped counters and a save-first upload gate

### Patch Changes

- Updated dependencies
  - @byline/admin@3.19.0
  - @byline/auth@3.19.0
  - @byline/core@3.19.0

## 3.18.0

### Patch Changes

- Updated dependencies [43d3d97]
  - @byline/core@3.18.0
  - @byline/admin@3.18.0
  - @byline/auth@3.18.0

## 3.17.1

### Patch Changes

- fixed upload fields nested in group/array/blocks — recursive upload-field discovery, upload transport resolution, and storage cleanup on delete
- Updated dependencies
  - @byline/admin@3.17.1
  - @byline/auth@3.17.1
  - @byline/core@3.17.1

## 3.17.0

### Minor Changes

- added conditional field visibility (`condition` on schema fields) and cross-field writes via the field-hook context's `setFieldValue`

### Patch Changes

- Updated dependencies
  - @byline/admin@3.17.0
  - @byline/auth@3.17.0
  - @byline/core@3.17.0

## 3.16.1

### Patch Changes

- fixed nested file/image uploads not rendering in array and group fields by threading `collectionPath` through
- Updated dependencies
  - @byline/admin@3.16.1
  - @byline/auth@3.16.1
  - @byline/core@3.16.1

## 3.16.0

### Minor Changes

- added cross-collection zone search + hydrate (`client.search({ zone })`) and row-level authorization on search; added `hasMany` multi-select relation picker and `$some` / `$every` / `$none` query quantifiers

### Patch Changes

- Updated dependencies
  - @byline/admin@3.16.0
  - @byline/auth@3.16.0
  - @byline/core@3.16.0

## 3.15.2

### Patch Changes

- fixed **`@byline/core`** `buildSearchDocument` so `search.body` entries that name a container field (`blocks` / `array` / `group`) are walked recursively, indexing nested richtext/text leaves — block-based prose was previously absent from the search index
- Updated dependencies
  - @byline/admin@3.15.2
  - @byline/auth@3.15.2
  - @byline/core@3.15.2

## 3.15.1

### Patch Changes

- fixed `@byline/search-postgres` `migrate()` crashing under a bundled production server (Nitro) by embedding its SQL — it previously read the `.sql` files relative to `import.meta.url`, which a bundle breaks (ENOENT on boot)
- Updated dependencies
  - @byline/admin@3.15.1
  - @byline/auth@3.15.1
  - @byline/core@3.15.1

## 3.15.0

### Minor Changes

- added full-text search: new `@byline/search-postgres` provider, the `SearchProvider` seam in `@byline/core`, `client.collection().search()`, lifecycle indexing + reindex, and the docs search frontend
  added the `lexicalToText` richtext extractor and generalised the relation `picker` config to `admin.itemView`

### Patch Changes

- Updated dependencies
  - @byline/admin@3.15.0
  - @byline/auth@3.15.0
  - @byline/core@3.15.0

## 3.14.0

### Minor Changes

- added hasMany ordered multi-target relations — schema flag, indexed array storage, array-of-envelopes populate, and a drag-reorder/add/remove editor widget

### Patch Changes

- Updated dependencies
  - @byline/admin@3.14.0
  - @byline/auth@3.14.0
  - @byline/core@3.14.0

## 3.13.3

### Patch Changes

- fixed admin theme switch being clobbered on navigation and blocks/array field items disappearing across tab switches
- Updated dependencies
  - @byline/admin@3.13.3
  - @byline/auth@3.13.3
  - @byline/core@3.13.3

## 3.13.2

### Patch Changes

- refined `@byline/ui` prose typography — looser list-item spacing and primary-colored `ul` disc markers — plus normal-weight alert titles
- Updated dependencies
  - @byline/admin@3.13.2
  - @byline/auth@3.13.2
  - @byline/core@3.13.2

## 3.13.1

### Patch Changes

- refined `@byline/ui` prose typography styles alongside docs index layout and prev/next css updates
- Updated dependencies
  - @byline/admin@3.13.1
  - @byline/auth@3.13.1
  - @byline/core@3.13.1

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
  - @byline/admin@3.13.0
  - @byline/auth@3.13.0
  - @byline/core@3.13.0

## 3.12.2

### Patch Changes

- fixed a **`@byline/ui`** drawer console warning by wrapping the popup in Base UI's viewport; refactored the **`@byline/admin`** form-renderer / form-context internals (no behavioural change)
- Updated dependencies
  - @byline/admin@3.12.2
  - @byline/auth@3.12.2
  - @byline/core@3.12.2

## 3.12.1

### Patch Changes

- **`@byline/richtext-lexical`** editor loading placeholder now renders a document-shaped skeleton (heading, paragraphs, image, sub-heading) instead of a flat block of shimmer rows
- Updated dependencies
  - @byline/admin@3.12.1
  - @byline/auth@3.12.1
  - @byline/core@3.12.1

## 3.12.0

### Minor Changes

- added Spanish, German, Italian, Simplified Chinese and Korean admin interface translations, plus an account colour-theme switch (light/dark/system)
  localised the account preferences drawer and moved the language menu off Tailwind to a CSS module

### Patch Changes

- Updated dependencies
  - @byline/admin@3.12.0
  - @byline/auth@3.12.0
  - @byline/core@3.12.0

## 3.11.3

### Patch Changes

- polished the admin shell UI — compact menu-drawer items now render as square icon buttons
- Updated dependencies
  - @byline/admin@3.11.3
  - @byline/auth@3.11.3
  - @byline/core@3.11.3

## 3.11.2

### Patch Changes

- added the `/admin/activity` route to the **`@byline/cli`** scaffold template so a fresh `byline init` wires the system activity area — the template had every other admin route but not activity, so fresh installs rendered the Activity menu item yet 404'd on the route (existing apps add the one-line route file themselves)
- Updated dependencies
  - @byline/admin@3.11.2
  - @byline/auth@3.11.2
  - @byline/core@3.11.2

## 3.11.1

### Patch Changes

- fixed **`@byline/admin`** packaging so the `admin-activity` subpath is exposed in `publishConfig.exports` — the v3.11.0 subpath was declared only in the top-level `exports`, so the published package omitted it and broke downstream production builds importing `@byline/admin/admin-activity`
- Updated dependencies
  - @byline/admin@3.11.1
  - @byline/auth@3.11.1
  - @byline/core@3.11.1

## 3.11.0

### Minor Changes

- added the system activity area (`/admin/activity`) — a paged, filterable feed over the version-stream + audit-log union, gated by the new `admin.activity.read` ability (audit Workstream 4)
  added hover tooltips to the collapsed admin sidebar menu icons

### Patch Changes

- Updated dependencies
  - @byline/admin@3.11.0
  - @byline/auth@3.11.0
  - @byline/core@3.11.0

## 3.10.1

### Patch Changes

- fixed a dev-only hydration crash from the use-sync-external-store CJS shim and made the **`@byline/db-postgres`** audit-log migration superuser-safe
  migrated host/webapp server fns off the deprecated `createServerFn().inputValidator()`
- Updated dependencies
  - @byline/admin@3.10.1
  - @byline/auth@3.10.1
  - @byline/core@3.10.1

## 3.10.0

### Minor Changes

- added the document-grain audit log: atomic audit rows for status, deletion, path, and available-locale changes, a gated auditLog() read, and a tabbed document-history view

### Patch Changes

- Updated dependencies
  - @byline/admin@3.10.0
  - @byline/auth@3.10.0
  - @byline/core@3.10.0

## 3.9.0

### Minor Changes

- added a request-scoped `withTransaction` capability to the Postgres adapter — multiple storage commands now commit or roll back atomically via AsyncLocalStorage propagation, with no transaction handle threaded through their signatures
  fixed a v3.8.0 regression where script/seed writes with a non-UUID actor (e.g. the docs import) crashed on the new `created_by` column — such system writes now persist NULL

### Patch Changes

- Updated dependencies
  - @byline/admin@3.9.0
  - @byline/auth@3.9.0
  - @byline/core@3.9.0

## 3.8.0

### Minor Changes

- added a per-version audit trail — the acting user and action behind every document version — surfaced as an audit strip in the admin history view
  fixed the history view to derive its identity column from useAsTitle and to keep page-size changes on the history route

### Patch Changes

- Updated dependencies
  - @byline/admin@3.8.0
  - @byline/auth@3.8.0
  - @byline/core@3.8.0

## 3.7.0

### Minor Changes

- markdown export: added the one-way `lexicalToMarkdown` serializer (**`@byline/richtext-lexical/server`**) and the `documentToMarkdown` assembler + `fields.richText.toMarkdown` seam (**`@byline/core`**) — the agent-readable surface behind `.md` routes and `llms.txt` (see docs/MARKDOWN-EXPORT.md)

### Patch Changes

- Updated dependencies
  - @byline/admin@3.7.0
  - @byline/auth@3.7.0
  - @byline/core@3.7.0

## 3.6.0

### Minor Changes

- create → edit: saving a new document now lands on its edit view instead of the collection list (**`@byline/host-tanstack-start`**); split **`@byline/core`**'s document-lifecycle service into per-operation modules (no behavioural change)

### Patch Changes

- Updated dependencies
  - @byline/admin@3.6.0
  - @byline/auth@3.6.0
  - @byline/core@3.6.0

## 3.5.1

### Patch Changes

- updated admin forms to set an explicit post method
- Updated dependencies
  - @byline/admin@3.5.1
  - @byline/auth@3.5.1
  - @byline/core@3.5.1

## 3.5.0

### Minor Changes

- reworked richtext admonitions for full markdown round-trip with doc-import detection; added responsive sizing and transparency to UI alerts

### Patch Changes

- Updated dependencies
  - @byline/admin@3.5.0
  - @byline/auth@3.5.0
  - @byline/core@3.5.0

## 3.4.1

### Patch Changes

- fixed the **`@byline/richtext-lexical`** admonition markdown transformer so `:::note[Title]` directives convert in the as-you-type shortcut path (not just the source toggle)
- Updated dependencies
  - @byline/admin@3.4.1
  - @byline/auth@3.4.1
  - @byline/core@3.4.1

## 3.4.0

### Minor Changes

- added a document-level markdown source toggle to the **`@byline/richtext-lexical`** editor, with table + admonition round-trip transformers
  fixed code blocks to scroll horizontally with a pinned line-number gutter instead of wrapping

### Patch Changes

- Updated dependencies
  - @byline/admin@3.4.0
  - @byline/auth@3.4.0
  - @byline/core@3.4.0

## 3.3.1

### Patch Changes

- refined the immediate-save confirmation modal styling and layout
- Updated dependencies
  - @byline/admin@3.3.1
  - @byline/auth@3.3.1
  - @byline/core@3.3.1

## 3.3.0

### Patch Changes

- Updated dependencies
  - @byline/core@3.3.0
  - @byline/admin@3.3.0
  - @byline/auth@3.3.0

## 3.2.1

### Patch Changes

- removed lodash-es from the client bundle graph in `@byline/admin` and `@byline/richtext-lexical`, replacing it with local helpers to trim a transitive dependency
- Updated dependencies
  - @byline/admin@3.2.1
  - @byline/auth@3.2.1
  - @byline/core@3.2.1

## 3.2.0

### Minor Changes

- added a lazy-loader form for collection and upload hooks (`hooks: () => import('./hooks.js')`) that keeps server-only hook code out of the isomorphic client bundle

### Patch Changes

- Updated dependencies
  - @byline/admin@3.2.0
  - @byline/auth@3.2.0
  - @byline/core@3.2.0

## 3.1.1

### Patch Changes

- added `@byline/richtext-lexical/config` subpath for eager-light editor registration plus name-based extension toggling; fixed `availableLocales` reads to follow the configured content-locale order
- Updated dependencies
  - @byline/admin@3.1.1
  - @byline/auth@3.1.1
  - @byline/core@3.1.1

## 3.1.0

### Minor Changes

- threaded the document's canonical (source-locale) `path` into the write-side collection hook contexts (`afterCreate`, `afterUpdate`, before/after `statusChange`, before/after `unpublish`, before/after `delete`) so cache-invalidation, CDN-purge, webhook, and search-reindex hooks can act on the specific document/URL
- edd5228: threaded the document's canonical (source-locale) `path` into the write-side
  collection hook contexts — `afterCreate`, `afterUpdate`, `beforeUnpublish` /
  `afterUnpublish`, `beforeDelete` / `afterDelete`, and `beforeStatusChange` /
  `afterStatusChange` now carry `path` so cache-invalidation, CDN-purge, webhook,
  and search-reindex hooks can act on the specific document/URL instead of
  invalidating the whole collection. Added a narrow `getCurrentPath` storage query
  (reusing the existing source-locale path projection) to back it. Additive and
  backward-compatible; `beforeCreate` stays path-free because the path is not
  resolved until after it runs.

### Patch Changes

- Updated dependencies
- Updated dependencies [edd5228]
  - @byline/admin@3.1.0
  - @byline/auth@3.1.0
  - @byline/core@3.1.0

## 3.0.2

### Patch Changes

- added a Delete Locale document action and an unsaved-changes prompt before guarded document actions
  fixed the locale badge on localized fields nested in blocks, groups, and arrays
- Updated dependencies
  - @byline/admin@3.0.2
  - @byline/auth@3.0.2
  - @byline/core@3.0.2

## 3.0.1

### Patch Changes

- added an active-state cue to the richtext AI toolbar button and refined toolbar icon hover/active states (**`@byline/richtext-lexical`**, **`@byline/ai`**)
- Updated dependencies
  - @byline/admin@3.0.1
  - @byline/auth@3.0.1
  - @byline/core@3.0.1

## 3.0.0

### Major Changes

- added switchable default content locale (per-document `source_locale`) and `availableLocales` editorial advertising with a sidebar widget, wired end-to-end through the read/write paths plus routable content-locale frontend routing
  squashed db migrations to a single 3.0 baseline with a migration guide and standalone upgrade SQL script

### Patch Changes

- Updated dependencies
  - @byline/admin@3.0.0
  - @byline/auth@3.0.0
  - @byline/core@3.0.0

## 2.7.0

### Minor Changes

- added optional `i18n.content.localeDefinitions` for configuring per-content locale metadata

### Patch Changes

- Updated dependencies
  - @byline/admin@2.7.0
  - @byline/auth@2.7.0
  - @byline/core@2.7.0

## 2.6.1

### Patch Changes

- fixed **`@byline/richtext-lexical`** inline-image modal layout and auto-filled alt-text from picked media
  improved **`@byline/ui`** shimmer skeleton contrast/sizing and added a `lineHeight` control
- Updated dependencies
  - @byline/admin@2.6.1
  - @byline/auth@2.6.1
  - @byline/core@2.6.1

## 2.6.0

### Minor Changes

- shipped admin interface i18n — every shell surface renders in english/french with per-user locale preference
  moved document-editor forms/fields/widgets from **`@byline/ui`** into **`@byline/admin`**

### Patch Changes

- Updated dependencies
  - @byline/admin@2.6.0
  - @byline/auth@2.6.0
  - @byline/core@2.6.0

## 2.5.2

### Patch Changes

- fixed `@byline/cli` install path: corrected phase ordering, moved the pnpm builds allow-list to `pnpm-workspace.yaml`, and floored `@byline/*` deps at `^2.5.0`
  `@byline/core` promoted `id` to a reserved document-level key in where clauses
- Updated dependencies
  - @byline/admin@2.5.2
  - @byline/auth@2.5.2
  - @byline/core@2.5.2

## 2.5.1

### Patch Changes

- 7ed8425: fix(richtext-lexical): batched the link / inline-image populate fetch through `getDocumentsByDocumentIds` instead of `client.collection(...).find({ where: { id: { $in } } })`. `parseWhere` has no `id` handler, so the previous shape silently dropped the filter and returned arbitrary docs ordered by `created_at desc` — link embeds against any collection with more than one published doc could resolve to the wrong target (or trip the "internal link target not found" branch). Now mirrors the same adapter primitive relation populate already uses.
- Updated dependencies [7ed8425]
  - @byline/admin@2.5.1
  - @byline/auth@2.5.1
  - @byline/core@2.5.1

## 2.5.0

### Minor Changes

- added a write-time richtext embed walker and `CollectionDefinition.buildDocumentPath` hook for canonical internal-link path composition in **`@byline/core`** and **`@byline/richtext-lexical`**
  rendered in-page anchors, tel:, and mailto: hrefs without the external-link affordance in the link serializer

### Patch Changes

- Updated dependencies
  - @byline/admin@2.5.0
  - @byline/auth@2.5.0
  - @byline/core@2.5.0

## 2.4.4

### Patch Changes

- fixed select, autocomplete, and datepicker popovers rendering behind modal overlays
  removed `AutoLinkExtension` from `@byline/richtext-lexical` default extensions
- Updated dependencies
  - @byline/admin@2.4.4
  - @byline/auth@2.4.4
  - @byline/core@2.4.4

## 2.4.3

### Patch Changes

- fixed **`@byline/cli`** seed phases not finding `BYLINE_JWT_SECRET` and other secrets in `.env.local` on fresh installs
- Updated dependencies
  - @byline/admin@2.4.3
  - @byline/auth@2.4.3
  - @byline/core@2.4.3

## 2.4.2

### Patch Changes

- fixed **`@byline/cli`** persisting the Postgres superuser URL to `.byline-install.json` and pointed host-app env references at `.env.local`
- Updated dependencies
  - @byline/admin@2.4.2
  - @byline/auth@2.4.2
  - @byline/core@2.4.2

## 2.4.1

### Patch Changes

- moved admin UI verticals into **`@byline/admin`** with per-vertical scoped exports, leaving **`@byline/ui`** as kit, form runtime, and shared widgets
  **`@byline/ui`** `DiffModal` now takes `loadHistoricalVersion` as a prop and lives at `widgets/diff-viewer` (decoupled from admin services)
- Updated dependencies
  - @byline/admin@2.4.1
  - @byline/auth@2.4.1
  - @byline/core@2.4.1

## 2.4.0

### Minor Changes

- **`@byline/richtext-lexical`** lazy-loaded the editor module graph from `lexicalEditor()` so public-route consumers no longer ship the editor, and rendered a `Shimmer` skeleton in place of the editor while that chunk loads
  **`@byline/cli`** scaffold split the `_byline` pathless layout into `route.tsx` + `route.lazy.tsx` to keep admin chrome off public pages

### Patch Changes

- Updated dependencies
  - @byline/admin@2.4.0
  - @byline/auth@2.4.0
  - @byline/core@2.4.0

## 2.3.3

### Patch Changes

- added optional Home link to the admin SignInForm and cleared the preview-mode cookie on admin sign-out
- Updated dependencies
  - @byline/admin@2.3.3
  - @byline/auth@2.3.3
  - @byline/core@2.3.3

## 2.3.2

### Patch Changes

- fixed an unconditional session cookie clear in **`@byline/host-tanstack-start`** that emitted `Set-Cookie` on every anonymous request, causing CDN cache bypass on public pages
- Updated dependencies
  - @byline/admin@2.3.2
  - @byline/auth@2.3.2
  - @byline/core@2.3.2

## 2.3.1

### Patch Changes

- fixed relation/file removal save crash in **`@byline/db-postgres`** and richtext caret-jump regression in **`@byline/richtext-lexical`**
- Updated dependencies
  - @byline/admin@2.3.1
  - @byline/auth@2.3.1
  - @byline/core@2.3.1

## 2.3.0

### Minor Changes

- Upload progress indicators and redesigned image and field fields.

### Patch Changes

- Updated dependencies
  - @byline/admin@2.3.0
  - @byline/auth@2.3.0
  - @byline/core@2.3.0

## 2.2.10

### Patch Changes

- storage-s3 ssr external in vite.config.ts
- Updated dependencies
  - @byline/admin@2.2.10
  - @byline/auth@2.2.10
  - @byline/core@2.2.10

## 2.2.9

### Patch Changes

- gated markdown import-docs example script and deps behind an opt-in prompt
- Updated dependencies
  - @byline/admin@2.2.9
  - @byline/auth@2.2.9
  - @byline/core@2.2.9

## 2.2.8

### Patch Changes

- Opened preview link in the current tab instead of a new tab. Added byline-icon.tsx to ui kit and updated admin bar. Removed year/month nesting from upload paths in s3 storage provider.
- Updated dependencies
  - @byline/admin@2.2.8
  - @byline/auth@2.2.8
  - @byline/core@2.2.8

## 2.2.7

### Patch Changes

- feat(host-tanstack-start): collapsed breadcrumb overflow into a dropdown on narrow viewports
- Updated dependencies
  - @byline/admin@2.2.7
  - @byline/auth@2.2.7
  - @byline/core@2.2.7

## 2.2.6

### Patch Changes

- Route progress indicator in admin shell. Admin shell mobile fixups.
- Updated dependencies
  - @byline/admin@2.2.6
  - @byline/auth@2.2.6
  - @byline/core@2.2.6

## 2.2.5

### Patch Changes

- feat(richtext-lexical): scoped floating text-format popover to nested composers by default.
- Updated dependencies
  - @byline/admin@2.2.5
  - @byline/auth@2.2.5
  - @byline/core@2.2.5

## 2.2.4

### Patch Changes

- exposed pg pool tuning via BYLINE_DB_POSTGRES_MAX_POOL / IDLE_TIMEOUT_MILLIS / CONNECTION_TIMEOUT_MILLIS
- Updated dependencies
  - @byline/admin@2.2.4
  - @byline/auth@2.2.4
  - @byline/core@2.2.4

## 2.2.3

### Patch Changes

- .env vars and byline postgres connection string refactor.
- Updated dependencies
  - @byline/core@2.2.3
  - @byline/admin@2.2.3
  - @byline/auth@2.2.3

## 2.2.2

### Patch Changes

- typed json/object/richText field data as JsonValue / JsonObject
- Updated dependencies
  - @byline/core@2.2.2
  - @byline/admin@2.2.2
  - @byline/auth@2.2.2

## 2.2.1

### Patch Changes

- Fixed workflow status error in single status workflows. Updated CLI.
- Updated dependencies
  - @byline/core@2.2.1
  - @byline/admin@2.2.1
  - @byline/auth@2.2.1

## 2.2.0

### Minor Changes

- Highlights

  - Counter field type — new allocator-assigned counter field that draws values from a shared group pool, perfect for cross-collection facet IDs (e.g.
    /library?t=1&t=4&t=9). Backed by Postgres sequences, registered automatically at boot, immutable after assignment, with structural validation
    banning counters inside array/blocks.
  - readOnly attribute on BaseField — render-time-only flag any field can declare to mount its widget in a non-editable state. Useful for computed
    values, externally-assigned IDs (DOIs, ISBNs), and workflow-locked fields. Honoured by NumericalField; other widgets will pick it up incrementally.
  - Unified audit timestamps — every created_at / updated_at column across the schema is now uniformly TIMESTAMPTZ(6) NOT NULL DEFAULT now(). Closes
    two pre-existing risks: locale-dependent reads on TIMESTAMP WITHOUT TIME ZONE, and ordering breaks from timestamp(0) second-truncation on fast
    writes. Single fresh migration (0000_cold_red_wolf.sql) collapses the previous two.
  - $in / $nin filter fix — field-level filters like where: { id: { $in: [...] } } now generate IN (...) SQL correctly. The previous shape emitted a
    row-constructor that Postgres rejected. Empty arrays short-circuit safely.

  CLI updates

  - Bundled migration template updated to the new single migration.
  - AI example wiring (@byline/ai) now ships out of the box on the news collection (title / summary / content). Six new AI files + the
    LexicalRichTextAi editor pattern + ai-plugin-text plugin demo. Five markdown-ingestion dev-deps added so byline/scripts/import-docs.ts runs cleanly
    in fresh installs.
  - Closed remaining example-tree drift against apps/webapp/byline (pages admin, media list view CSS, import-docs script + lib).
  - Interface locales now demo en + es to match where translations actually exist.

  Behaviour preserved

  All 169 integration tests, 591 unit tests, and the full typecheck stay green. No public-API breaks. The schema regen is non-destructive at the
  column-value level for any fresh install — but existing dev databases will need a pnpm db:init reset since the migration history changed.

### Patch Changes

- Updated dependencies
  - @byline/core@2.2.0
  - @byline/admin@2.2.0
  - @byline/auth@2.2.0

## 2.1.3

### Patch Changes

- Updated CLI with new dep versions and @byline/ai package. Updated vite.config.ts
- Updated dependencies
  - @byline/admin@2.1.3
  - @byline/auth@2.1.3
  - @byline/core@2.1.3

## 2.1.2

### Patch Changes

- fix(ai): clean dist before build to avoid shipping stale .js.map files.
- Updated dependencies
  - @byline/admin@2.1.2
  - @byline/auth@2.1.2
  - @byline/core@2.1.2

## 2.1.1

### Patch Changes

- fix(ai): use relative imports inside package to prevent duplicate React context.
- Updated dependencies
  - @byline/admin@2.1.1
  - @byline/auth@2.1.1
  - @byline/core@2.1.1

## 2.1.0

### Minor Changes

- AI package import fixes, CLI updates for db setup only.

### Patch Changes

- Updated dependencies
  - @byline/admin@2.1.0
  - @byline/auth@2.1.0
  - @byline/core@2.1.0

## 1.12.2

### Patch Changes

- Minor fixes in core (mostly CI / test / lint setup)
- Updated dependencies
  - @byline/admin@1.12.2
  - @byline/auth@1.12.2
  - @byline/core@1.12.2

## 1.12.1

### Patch Changes

- Simplified docs schema and admin examples, re-synced CLI templates.
- Updated dependencies
  - @byline/admin@1.12.1
  - @byline/auth@1.12.1
  - @byline/core@1.12.1

## 1.12.0

### Minor Changes

- Richtext refactor to Lexical extensions API, extensibility, and updated docs.

### Patch Changes

- Updated dependencies
  - @byline/admin@1.12.0
  - @byline/auth@1.12.0
  - @byline/core@1.12.0

## 1.11.2

### Patch Changes

- refactor(orderable): moved orderable flag from defineAdmin to defineCollection.
- Updated dependencies
  - @byline/core@1.11.2
  - @byline/admin@1.11.2
  - @byline/auth@1.11.2

## 1.11.1

### Patch Changes

- Re-sync'd CLI deps and templates.
- Updated dependencies
  - @byline/admin@1.11.1
  - @byline/auth@1.11.1
  - @byline/core@1.11.1

## 1.11.0

### Minor Changes

- Added orderable collections with drag-to-reorder list view.

### Patch Changes

- Updated dependencies
  - @byline/core@1.11.0
  - @byline/admin@1.11.0
  - @byline/auth@1.11.0

## 1.10.3

### Patch Changes

- @byline/ui (patch)

  ▎ Fixed inline field error messages not appearing when fields mount after validation has already run (e.g. switching to a tab whose error badge is
  ▎ non-zero after a failed save). Also addressed fixups for the search and calendar widgets.

  @byline/ui (patch)

  ▎ Renamed infonomic-_ class prefixes to byline-_ across the UI kit (button, input, label, alert, toast, dropdown, etc.) so global override handles
  ▎ match the package name. Migration: consumers overriding kit styles via the .infonomic-_ global classes (e.g. .infonomic-button, .infonomic-input)
  ▎ need to update their selectors to the .byline-_ equivalents. Internal CSS-module class names are unchanged.

- Updated dependencies
  - @byline/admin@1.10.3
  - @byline/auth@1.10.3
  - @byline/core@1.10.3

## 1.10.2

### Patch Changes

- New terminal state and revert to draft or published in form-renderer.
- Updated dependencies
  - @byline/admin@1.10.2
  - @byline/auth@1.10.2
  - @byline/core@1.10.2

## 1.10.1

### Patch Changes

- Styling of Copy to Locale modal actions.
- Updated dependencies
  - @byline/admin@1.10.1
  - @byline/auth@1.10.1
  - @byline/core@1.10.1

## 1.10.0

### Minor Changes

- Duplicate and Copy to Locale document lifecycle actions.

### Patch Changes

- Updated dependencies
  - @byline/admin@1.10.0
  - @byline/auth@1.10.0
  - @byline/core@1.10.0

## 1.9.1

### Patch Changes

- AI package clean up. Removed Vercel SDK options, cleaned up logging and help modal.
- Updated dependencies
  - @byline/admin@1.9.1
  - @byline/auth@1.9.1
  - @byline/core@1.9.1

## 1.9.0

### Minor Changes

- First phase of AI development - AI support in editable fields and richtext.

### Patch Changes

- Updated dependencies
  - @byline/admin@1.9.0
  - @byline/auth@1.9.0
  - @byline/core@1.9.0

## 1.8.2

### Patch Changes

- Sweep, clean, refactor and docs.
- Updated dependencies
  - @byline/admin@1.8.2
  - @byline/auth@1.8.2
  - @byline/core@1.8.2

## 1.8.1

### Patch Changes

- isolation: isolate - for base UI context stacking
- Updated dependencies
  - @byline/admin@1.8.1
  - @byline/auth@1.8.1
  - @byline/core@1.8.1

## 1.8.0

### Minor Changes

- feat — Per-collection path uniqueness, enforced at the database level.

  path has been promoted out of byline_document_versions into a dedicated byline_document_paths table keyed by (document_id, locale) with a unique
  constraint on (collection_id, locale, path). Two documents in the same collection can no longer share a path within the same locale.

  Storage adapter

  - pgAdapter() now requires defaultContentLocale (sourced from ServerConfig.i18n.content.defaultLocale).
  - Reads resolve path through a [requested, default] locale fallback chain via a single subquery — no double round-trips.
  - findByPath, list projections, and the relation-filter compiler all flow through the new path-resolution helpers.
  - current_documents / current_published_documents views no longer project path — locale is request-scoped, not view-scoped.

  Lifecycle

  - New ERR_PATH_CONFLICT error type. Postgres unique-violations on the path index are translated to it (walks the Drizzle / pg cause chain).
  - Translation-locale (locale !== defaultLocale) writes drop params.path silently with a logger.warn — phase 1 keeps paths default-locale territory;
    the existing path row is left untouched. The save proceeds normally.
  - restoreDocumentVersion no longer touches the path row (the existing row is sticky).

  @byline/client

  - Read methods default locale to the client's resolved defaultContentLocale instead of a hardcoded 'en'. Works correctly for non-'en' installations.

  Path widget

  - Renders read-only when editing a non-default content locale, with a help-text line explaining why. Prevents the lifecycle's translation-locale
    warn-and-drop being hit through the admin form.

  Schema reset

  - All prior migrations (0000–0003) collapsed into a single unified 0000_hard_madame_hydra.sql. CLI templates synced. No production installations
    exist; this is a clean reset.

  Tests

  - New integration tests in packages/db-postgres/src/modules/storage/tests/storage-document-paths.test.ts cover collision rejection, self-upsert
    idempotency, in-place path update, locale fallback in reads, and null-on-no-match.
  - New lifecycle tests in packages/core/src/services/document-lifecycle.test.node.ts cover translation-locale warn + drop, idempotent same-path
    no-warn, ERR_PATH_CONFLICT translation, and non-23505 rethrow.

  Docs

  - docs/DOCUMENT-PATHS.md rewritten to reflect the shipped model. Per-locale-paths phase reframed as purely additive (schema is already
    locale-keyed). Stale "Path uniqueness — decision and policy" entry removed from docs/TODO.md.

  Breaking changes

  - pgAdapter({ ... }) requires the new defaultContentLocale: string argument. Installations must add defaultContentLocale: i18n.content.defaultLocale
    to their server.config.ts.
  - byline_document_versions.path column has been dropped; downstream consumers reading it directly will need to query byline_document_paths (or use
    the storage adapter's read methods which transparently project it).

### Patch Changes

- Updated dependencies
  - @byline/core@1.8.0
  - @byline/admin@1.8.0
  - @byline/auth@1.8.0

## 1.7.7

### Patch Changes

- Reordered @layer cascade so typography sits below components and utils are highest precedence.
- Updated dependencies
  - @byline/admin@1.7.7
  - @byline/auth@1.7.7
  - @byline/core@1.7.7

## 1.7.6

### Patch Changes

- Reordered cascade layers so theme sits below components.
- Updated dependencies
  - @byline/admin@1.7.6
  - @byline/auth@1.7.6
  - @byline/core@1.7.6

## 1.7.5

### Patch Changes

- Inlined formatNumber helper in example media list view (webapp and cli template).
- Updated dependencies
  - @byline/admin@1.7.5
  - @byline/auth@1.7.5
  - @byline/core@1.7.5

## 1.7.4

### Patch Changes

- Migrated example media list and thumbnail views to CSS modules, updated CLI templates, and fixed up image field label and helptext.
- Updated dependencies
  - @byline/admin@1.7.4
  - @byline/auth@1.7.4
  - @byline/core@1.7.4

## 1.7.3

### Patch Changes

- Correct byline-ui scoped container divs in webapp and cli templates.
- Updated dependencies
  - @byline/admin@1.7.3
  - @byline/auth@1.7.3
  - @byline/core@1.7.3

## 1.7.2

### Patch Changes

- Scoped byline-ui to .byline-ui boundary and pinned cascade-layer order with tailwind. Updated cli template media list view.
- Updated dependencies
  - @byline/admin@1.7.2
  - @byline/auth@1.7.2
  - @byline/core@1.7.2

## 1.7.1

### Patch Changes

- Served uploads at runtime when using the local storage provider so new files appear without a rebuild.
- Updated dependencies
  - @byline/admin@1.7.1
  - @byline/auth@1.7.1
  - @byline/core@1.7.1

## 1.7.0

### Minor Changes

- Correct thumbnail rendering from variants and new lightbox widget.

### Patch Changes

- Updated dependencies
  - @byline/admin@1.7.0
  - @byline/auth@1.7.0
  - @byline/core@1.7.0

## 1.6.2

### Patch Changes

- Bundle analyzer and updated cli/manifest deps to include sharp.
- Updated dependencies
  - @byline/admin@1.6.2
  - @byline/auth@1.6.2
  - @byline/core@1.6.2

## 1.6.1

### Patch Changes

- Updated CLI templates.
- Updated dependencies
  - @byline/admin@1.6.1
  - @byline/auth@1.6.1
  - @byline/core@1.6.1

## 1.6.0

### Minor Changes

- - Lenient document reconstruction (@byline/client, @byline/db-postgres, @byline/ui): the admin edit path now does a best-effort reconstruction of
    documents even when stored data is partially inconsistent, rather than failing hard. The form renderer gracefully handles missing or mismatched
    field data.
    - SelectField label fix (@byline/ui): field.label was not being rendered; fixed.
    - Pages preview URLs (webapp): pages collection now supports area-based preview URLs, with new public routes for /about/:slug and /legal/:slug.
      Example collection schemas updated accordingly.

### Patch Changes

- Updated dependencies
  - @byline/admin@1.6.0
  - @byline/auth@1.6.0
  - @byline/core@1.6.0

## 1.4.0

### Minor Changes

- be3a5ee: New: defineField helper (feat(core))
  Mirror of defineCollection / defineBlock for single fields. Locks in literal types when a field is authored outside a fields: [...] array — useful
  for fields shared across multiple collections, or for surfacing definition-site type errors without waiting for placement. Replaces the as const
  satisfies Field pattern. Companion publishedOnField factory now lives in apps/webapp/byline/fields/ and replaces three inline copies in the docs,
  news, and pages schemas.

  Internal: shared field-tree walker (refactor(core))
  Extracted walkFieldTree (in packages/core/src/services/) plus tests, and rebuilt both populate (relation traversal) and richtext-populate on top.
  ~120 lines of duplicated traversal logic deleted; behaviour-preserving. Sets up future field-walking surfaces (validation, indexing, beforeRead
  scoping) to share one tree-walk implementation.

  Tightened: CollectionAdminConfig.preview contract (refactor(core))
  Removed the unused populate?: PopulateSpec option from the preview block — it was declared but never consumed by any loader. Documented what is
  actually available on doc inside preview.url(...): top-level columns (including the reserved path), every source-collection field under doc.fields,
  and direct relation targets via the edit view's blanket depth-1 populate (picker projection). The four seeded admin configs (docs, news, pages,
  media) updated to match.

  ▎ ⚠️ Breaking (theoretical): CollectionAdminConfig.preview.populate removed from the public type. Safe in practice — the field had no consumer code,
  ▎ so any external preview.populate: { … } was already a no-op. If you've authored one, drop the property; the rest of the preview shape is
  ▎ unchanged.

### Patch Changes

- Updated dependencies [be3a5ee]
  - @byline/core@1.5.0
  - @byline/admin@1.4.0
  - @byline/auth@1.4.0

## 1.3.1

### Patch Changes

- Updated dependencies [1a325ea]
  - @byline/core@1.4.0
  - @byline/admin@1.3.1

## 1.3.0

### Minor Changes

- 3a58877: - @byline/storage-s3 — released as the production-ready S3 storage adapter. Image variants now generate end-to-end through storage.upload() (no
  local-filesystem assumption). Added optional default-credential-chain support (omit accessKeyId / secretAccessKey to let the AWS SDK resolve via IAM
  role / SSO / env / ~/.aws/credentials), plus sessionToken, acl, cacheControl, metadata (static or per-upload supplier), and a clientConfig
  pass-through for advanced S3Client tuning. Exports the new S3MetadataSupplier type.
  - @byline/core — breaking: generateImageVariants in @byline/core/image now takes (buffer, mimeType, storedFile, storage, sizes, logger) and writes
    variants via storage.upload(...). Variant bytes are produced in-memory by Sharp and persisted through the configured provider — no node:fs access.
    Added targetStoragePath?: string to UploadFileOptions so callers can pin the destination key (used by the variant pipeline to place sibling
    objects). Custom IStorageProvider implementations should honour targetStoragePath to participate in variant generation.
  - @byline/storage-local — honours UploadFileOptions.targetStoragePath when present.
  - @byline/host-tanstack-start — dropped the 'uploadDir' in storage runtime branch in the upload server fn. Variant generation now delegates to the
    provider-agnostic generateImageVariants helper, so S3 (and any future provider) gets variants for free.
  - @byline/cli — both byline/server.config.ts and byline-examples/server.config.ts templates carry a commented s3StorageProvider({...}) example wired
    to BYLINE*STORAGE_S3*\* env vars, alongside the active local provider call.
  - Workspace-wide formatting pass — applied accumulated Biome lint output across @byline/client, @byline/host-tanstack-start,
    @byline/richtext-lexical, and @byline/ui (merged duplicate imports, re-wrapped long signatures, and replaced a few ! non-null assertions with ?.
    optional chaining via Biome's noNonNullAssertion unsafe fix). No behavioural change.
  - @byline/webapp — added the same commented S3 example to byline/server.config.ts, plus a BYLINE*STORAGE_S3*\* block to .env.example. Migrated
    byline/scripts/regenerate-media.ts to the new variant helper.

### Patch Changes

- Updated dependencies [3a58877]
  - @byline/core@1.3.0
  - @byline/admin@1.3.0
  - @byline/auth@1.3.0

## 1.2.1

### Patch Changes

- 2859790: - @byline/host-tanstack-start — decoupled the host adapter from concrete DB and storage implementations. The host's source code no longer imports
  from @byline/db-postgres or @byline/storage-local; both have been removed from peerDependencies. Concrete adapters now arrive entirely through the BylineCore / ServerConfig DI seam, and the contract lives in TypeScript interfaces (IDbAdapter, IStorageProvider, AdminStore). Consumers can swap in @byline/storage-s3 (or future DB adapters) without the host needing to know.
  - @byline/core — added a new @byline/core/image subpath exporting the storage-agnostic image-processing helpers (extractImageMeta generateImageVariants, isBypassMimeType, plus the ImageMeta / ImageVariantResult / ProcessImageResult types). Adds sharp as a runtime dependency.
  - @byline/storage-local — breaking: removed the image-processor exports (extractImageMeta, generateImageVariants, isBypassMimeType, and their types). They have moved to @byline/core/image. The package now exports only localStorageProvider and its config type. sharp is no longer a dependency. Update imports from @byline/storage-local → @byline/core/image.
- Updated dependencies [2859790]
  - @byline/core@1.2.1
  - @byline/admin@1.2.1
  - @byline/auth@1.2.1

## 1.2.0

### Minor Changes

- 74a3013: - @byline/ui — consolidated the React entry surface. Standardised every consumer import on @byline/ui/react and removed the bare @byline/ui JS export from the exports map. The bare specifier now raises ERR_PACKAGE_PATH_NOT_EXPORTED; switch any external imports to @byline/ui/react. CSS subpath exports are unchanged.
  - Admin / document history — added a "make current" restore action on the document history view, letting an admin promote any prior version back to the current revision from the history UI.
  - @byline/db-postgres — fixed an EAV insert-boundary regression where datetime field values arriving as ISO strings (rather than Date instances) were rejected. The adapter now tolerates string-shaped date values and coerces them at the insert boundary.

### Patch Changes

- Updated dependencies [74a3013]
  - @byline/core@1.2.0
  - @byline/admin@1.2.0
  - @byline/auth@1.2.0

## 1.1.0

### Minor Changes

- a5127f5: Removed lodash-es and updated CLI deps. Collapsed @byline/ui exports to single /react entry. Renamed admin Row/Group/Tabs to AdminRow/AdminGroup/AdminTabs.

### Patch Changes

- Updated dependencies [a5127f5]
  - @byline/admin@1.1.0
  - @byline/auth@1.1.0
  - @byline/core@1.1.0

## 1.0.0

### Major Changes

- 002a29a: First major verison of Byline. Initial version of CLI.

### Patch Changes

- Updated dependencies [002a29a]
  - @byline/admin@1.0.0
  - @byline/auth@1.0.0
  - @byline/core@1.0.0

## 0.10.6

### Patch Changes

- d58a16f: Updated vite.config.ts configuration in webapp and CLI template.
- Updated dependencies [d58a16f]
  - @byline/admin@0.10.6
  - @byline/auth@0.10.6
  - @byline/core@0.10.6

## 0.10.5

### Patch Changes

- 7cae939: More work on experimental CLI
- 3185c48: More work on Nitro compatible vite.config.ts template.
- Updated dependencies [7cae939]
- Updated dependencies [3185c48]
  - @byline/admin@0.10.5
  - @byline/auth@0.10.5
  - @byline/core@0.10.5

## 0.10.4

### Patch Changes

- 74fc714: Fixups for nitro, and new \_byline pathless route.
- Updated dependencies [74fc714]
  - @byline/admin@0.10.4
  - @byline/auth@0.10.4
  - @byline/core@0.10.4

## 0.10.3

### Patch Changes

- Removed sourcemaps from outputs.
- Updated dependencies
  - @byline/admin@0.10.3
  - @byline/auth@0.10.3
  - @byline/core@0.10.3

## 0.10.2

### Patch Changes

- Fixups for packages exports.
- Updated dependencies
  - @byline/admin@0.10.2
  - @byline/auth@0.10.2
  - @byline/core@0.10.2

## 0.10.1

### Patch Changes

- 10bf19a: Re-publish with removed argon2 dependency. Experimental CLI.
- Updated dependencies [10bf19a]
  - @byline/admin@0.10.1
  - @byline/auth@0.10.1
  - @byline/core@0.10.1

## 0.10.0

### Minor Changes

- 0700fe2: Consolidated all UI components into a single @byline/ui UI kit.

### Patch Changes

- Updated dependencies [0700fe2]
  - @byline/admin@0.10.0
  - @byline/auth@0.10.0
  - @byline/core@0.10.0

## 0.9.3

### Patch Changes

- 9d546c3: Initial npm release.
- Updated dependencies [9d546c3]
  - @byline/admin@0.9.3
  - @byline/auth@0.9.3
  - @byline/core@0.9.3

## 0.9.2

### Patch Changes

- Changeset test.
- Updated dependencies
  - @byline/admin@0.9.2
  - @byline/auth@0.9.2
  - @byline/core@0.9.2
