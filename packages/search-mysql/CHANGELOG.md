# @byline/search-mysql

## 7.2.0

### Minor Changes

- package review stabilisation: hardened patch paths, stored file locations, filters, locale defaults, accessibility and hooks; added opt-in strict query validation in **`@byline/client`**
  fixed a production build that answered every request with an error (**`@byline/admin`**) and brought the **`@byline/cli`** templates level with the reference application, including the CSS layer-order plugin

### Patch Changes

- Updated dependencies
  - @byline/core@7.2.0
  - @byline/search-analysis@7.2.0

## 7.1.3

### Patch Changes

- scoped **`@byline/richtext-lexical`** editor css so it no longer leaks into host pages, and fixed committed-hook save warnings, translated default workflow verbs and reduced-motion button ripples
- Updated dependencies
  - @byline/core@7.1.3
  - @byline/search-analysis@7.1.3

## 7.1.2

### Patch Changes

- fixed accordion, tabs, checkbox, dropdown and alert behaviour in **`@byline/ui`** and added internal css contracts and `byline-*` hooks across 42 ui modules
- Updated dependencies
  - @byline/core@7.1.2
  - @byline/search-analysis@7.1.2

## 7.1.1

### Patch Changes

- fixed the **`@byline/ui`** DatePicker Month/Year dropdowns opening behind the calendar popover when `--z-index-popover` is above 100
- Updated dependencies
  - @byline/core@7.1.1
  - @byline/search-analysis@7.1.1

## 7.1.0

### Minor Changes

- added editorial block labels (**`block.setLabel`** patch, inline rename in the admin blocks field and AI assistant tree) and `defaultValue` for blocks fields

### Patch Changes

- Updated dependencies
  - @byline/core@7.1.0
  - @byline/search-analysis@7.1.0

## 7.0.0

### Major Changes

- replaced the per-field AI plugins with one **`@byline/ai`** AI Assistant panel beside every document form, gated by a new `ai.use` ability (**breaking**: see the AI assistant upgrade notes)

### Patch Changes

- Updated dependencies [5eb7a47]
- Updated dependencies
  - @byline/core@7.0.0
  - @byline/search-analysis@7.0.0

## 6.16.0

### Minor Changes

- sped up storage list and single-document reads (**`findOne`** skips the count via a new `skipTotal` hint, collection-scoped list reads, single-statement PostgreSQL pages) and exported shared document reconstruction from **`@byline/core`**
  fixed **`@byline/cli`** MySQL setup on mysql2 3.26 by honouring `allowPublicKeyRetrieval=true` on loopback connections

### Patch Changes

- Updated dependencies [eed1676]
- Updated dependencies
- Updated dependencies [b325971]
  - @byline/core@6.16.0
  - @byline/search-analysis@6.16.0

## 6.15.0

### Minor Changes

- kept editor tabs, collapsed items, focus, scroll position and caret across saves and content-locale switches (#97, #98)

### Patch Changes

- Updated dependencies
  - @byline/core@6.15.0
  - @byline/search-analysis@6.15.0

## 6.14.1

### Patch Changes

- fixed **`@byline/db-postgres`** storage status flagging restored databases whose varchar check constraints PostgreSQL re-parsed during dump and restore
- Updated dependencies
  - @byline/core@6.14.1
  - @byline/search-analysis@6.14.1

## 6.14.0

### Minor Changes

- added adapter-owned core storage migrations with journaled `byline storage status`, `adopt` and `migrate` commands for **`@byline/db-postgres`** and **`@byline/db-mysql`**, replacing the cli baseline squash

### Patch Changes

- Updated dependencies
  - @byline/core@6.14.0
  - @byline/search-analysis@6.14.0

## 6.13.4

### Patch Changes

- fixed relation-summary tiles losing item-view fields such as media thumbnails, and list views ignoring `defaultSort`, when a server had not yet loaded the admin config
- Updated dependencies
  - @byline/core@6.13.4
  - @byline/search-analysis@6.13.4

## 6.13.3

### Patch Changes

- fixed toggling a field's `localized` flag (reads convert old rows, saves repair them) and preserved translations by item `_id` across structural single-locale saves
- Updated dependencies [cfdf261]
- Updated dependencies
- Updated dependencies [eb5ba70]
- Updated dependencies [86b0ec4]
  - @byline/core@6.13.3
  - @byline/search-analysis@6.13.3

## 6.13.2

### Patch Changes

- fixed **`@byline/cli`** `byline init` overwriting customized vite settings or crashing when updating them, and reported merges that still need hand edits as manual
- Updated dependencies
  - @byline/core@6.13.2
  - @byline/search-analysis@6.13.2

## 6.13.1

### Patch Changes

- fixed thrown server-function responses reaching the client as 200 under nitro 3 release candidates by disabling srvx fastresponse in **`@byline/host-tanstack-start`** hosts, and pinned nitro 3.0.261029-rc in **`@byline/cli`**
- Updated dependencies
  - @byline/core@6.13.1
  - @byline/search-analysis@6.13.1

## 6.13.0

### Minor Changes

- added provisional extraction provider contracts, verified source reads and the new **`@byline/extraction-conformance`** kit

### Patch Changes

- Updated dependencies [5ae6b48]
- Updated dependencies
  - @byline/core@6.13.0
  - @byline/search-analysis@6.13.0

## 6.12.1

### Patch Changes

- fixed **`@byline/host-tanstack-start`** analytics navigation events to report the public URL under router rewrites, and updated dependencies including lexical 0.53
- Updated dependencies
  - @byline/core@6.12.1
  - @byline/search-analysis@6.12.1

## 6.12.0

### Minor Changes

- recorded stored-file content identity (SHA-256 `fileHash` and storage validators) with bound storage reads and an idempotent backfill, and fixed **`@byline/ai`** structured generation on Claude Opus 5.5 and Sonnet 5.5

### Patch Changes

- Updated dependencies
- Updated dependencies [242346c]
  - @byline/core@6.12.0
  - @byline/search-analysis@6.12.0

## 6.11.0

### Minor Changes

- enforced the css layer contract across **`@byline/ui`** and the cms, reserving a host `overrides` layer below tailwind utilities and adding **`@byline/ui/css-layers`**

### Patch Changes

- Updated dependencies
  - @byline/core@6.11.0
  - @byline/search-analysis@6.11.0

## 6.10.1

### Patch Changes

- fixed `where` operator objects silently applying only their first operator — every operator now applies (ANDed), and empty or unknown operators throw `ERR_VALIDATION`
- Updated dependencies
- Updated dependencies [789bedf]
  - @byline/core@6.10.1
  - @byline/search-analysis@6.10.1

## 6.10.0

### Minor Changes

- added integer range facets (`rangeFacets`) and the advertise-only `structuredFilters` capability to the search contract; updated dependencies

### Patch Changes

- Updated dependencies [824c407]
- Updated dependencies
  - @byline/core@6.10.0
  - @byline/search-analysis@6.10.0

## 6.9.0

### Minor Changes

- added _unavailableBlocks read warnings for removed block types (content writes now drop them) and copy/download json in the api view; renamed admin config slug to path

### Patch Changes

- Updated dependencies
  - @byline/core@6.9.0
  - @byline/search-analysis@6.9.0

## 6.8.0

### Minor Changes

- added optional passkey sign-in for admin users, background cleanup of expired authentication records and native passkey upgrade scripts

### Patch Changes

- Updated dependencies [825075f]
- Updated dependencies
  - @byline/core@6.8.0
  - @byline/search-analysis@6.8.0

## 6.7.2

### Patch Changes

- updated dependencies across the workspace, including TanStack Start 1.169
- Updated dependencies
  - @byline/core@6.7.2
  - @byline/search-analysis@6.7.2

## 6.7.1

### Patch Changes

- fixed **`@byline/client`** public searches returning a page-local `total` and dropping provider facets, a 6.7.0 regression that broke search pagination and facet counts
- Updated dependencies
  - @byline/core@6.7.1
  - @byline/search-analysis@6.7.1

## 6.7.0

### Patch Changes

- Updated dependencies [0760276]
  - @byline/core@6.7.0
  - @byline/search-analysis@6.7.0

## 6.6.0

### Minor Changes

- fixed **`@byline/cli`** rejecting apps that were not on the very latest release, and clarified the database login prompt during setup
  updated the starter templates to the `position` block option and a typed block registry

### Patch Changes

- Updated dependencies
  - @byline/core@6.6.0
  - @byline/search-analysis@6.6.0

## 6.5.0

### Minor Changes

- added optional click-through links to inline images in **`@byline/richtext-lexical`**, targeting a Byline document or an arbitrary url, with the document target refreshed on save and read and its anchor dropped rather than broken when that target goes away
  migrated to the Lexical 0.51 code and serialization apis, and made the password reveal toggle keyboard accessible across every admin password field

### Patch Changes

- Updated dependencies
  - @byline/core@6.5.0
  - @byline/search-analysis@6.5.0

## 6.4.0

### Minor Changes

- enforced the declared field contract on every content save and required publication abilities for a non-default initial status, with version restore exempt so historical content stays recoverable
  fixed stale asynchronous field hooks, repeated uploads after a partial failure, missed form subscriptions and inconsistent read-only presentation in the editor

### Patch Changes

- Updated dependencies [0759244]
- Updated dependencies
  - @byline/core@6.4.0
  - @byline/search-analysis@6.4.0

## 6.3.0

### Minor Changes

- added a relation-picker create link and explicit refresh, with host-supplied create-affordance capabilities on field services
  scoped form and field DOM ids per form instance, fixing id collisions and submit leakage from portalled child forms

### Patch Changes

- Updated dependencies
  - @byline/core@6.3.0
  - @byline/search-analysis@6.3.0

## 6.2.1

### Patch Changes

- extracted **`@byline/admin`**'s form submission, layout and page chrome out of FormContent
  widened save re-entry protection to cover validation through submission
- Updated dependencies
  - @byline/core@6.2.1
  - @byline/search-analysis@6.2.1

## 6.2.0

### Minor Changes

- made the admin tab strip overflow-aware, with horizontal scrolling, drag-to-scroll on desktop and an all-tabs menu when tabs exceed the column
  closed the tablist accessibility gaps: roving tabindex, arrow/Home/End traversal and aria-controls panel wiring

### Patch Changes

- Updated dependencies
  - @byline/core@6.2.0
  - @byline/search-analysis@6.2.0

## 6.1.0

### Minor Changes

- added `CollectionAdminConfig.lockPath` — a collection can declare its document paths managed, rendering the admin path widget read-only in both create and edit mode

### Patch Changes

- Updated dependencies
  - @byline/core@6.1.0
  - @byline/search-analysis@6.1.0

## 6.0.3

### Patch Changes

- fixed admin list sort direction in **`@byline/host-tanstack-start`** when the host router preserves URL search values as strings — `desc=false` now reads as ascending in collection, admin-user, and version-history lists
- Updated dependencies
  - @byline/core@6.0.3
  - @byline/search-analysis@6.0.3

## 6.0.2

### Patch Changes

- fixed field-level list sort direction on tied and empty values in **`@byline/db-postgres`** and **`@byline/db-mysql`**
  added an analytics timeseries hover card and a sticky per-user dashboard period
- Updated dependencies
  - @byline/core@6.0.2
  - @byline/search-analysis@6.0.2

## 6.0.1

### Patch Changes

- **`@byline/ui`** stopped publishing the `development` export condition, which pointed consumers at TypeScript source inside `node_modules`
- Updated dependencies
  - @byline/core@6.0.1
  - @byline/search-analysis@6.0.1

## 6.0.0

### Major Changes

- **`@byline/richtext-lexical`** made a field's resolved editor decide which structures it accepts, adapting stored content on load
  **`@byline/search-postgres`** repaired installations left without the search index metadata table

### Patch Changes

- Updated dependencies
  - @byline/core@6.0.0
  - @byline/search-analysis@6.0.0

## 5.2.0

### Minor Changes

- refreshed **`@byline/ai`**'s curated provider model lists to the current text-handling generations — each provider now offers a flagship, balanced, and low-cost option, with new defaults
  
  fixed the release publish script so a failed `npm publish` propagates out instead of reporting success

### Patch Changes

- Updated dependencies
  - @byline/core@5.2.0
  - @byline/search-analysis@5.2.0

## 5.1.4

### Patch Changes

- **`@byline/admin`** capped analytics dashboard cards at ten rows with a paged view-all dialog and localised country names
- Updated dependencies
  - @byline/core@5.1.4
  - @byline/search-analysis@5.1.4

## 5.1.3

### Patch Changes

- **`@byline/host-tanstack-start`** renewed expired admin sessions in place on admin navigation and recovered the public admin bar and preview mode after access expiry
  replaced the sign-in session check text with a spinner and styled its error states
- Updated dependencies
  - @byline/core@5.1.3
  - @byline/search-analysis@5.1.3

## 5.1.2

### Patch Changes

- Fixed **`@byline/db-postgres`**, **`@byline/analytics-postgres`** and **`@byline/search-postgres`** publishing `pg` types in their public declarations while `@types/pg` was only a devDependency, which left consumers with an untyped `pool` and implicit-any errors in their own code.
- Updated dependencies
  - @byline/core@5.1.2
  - @byline/search-analysis@5.1.2

## 5.1.1

### Patch Changes

- Styled and translated the account-mismatch session interstitial in **`@byline/host-tanstack-start`** — it now renders a centred card using the admin's own typography and colour tokens, with UI Kit buttons, across all eight admin locales.
- Updated dependencies
  - @byline/core@5.1.1
  - @byline/search-analysis@5.1.1

## 5.1.0

### Patch Changes

- Updated dependencies [4d02070]
  - @byline/core@5.1.0
  - @byline/search-analysis@5.1.0

## 5.0.0

### Patch Changes

- Updated dependencies [f8ece18]
  - @byline/core@5.0.0
  - @byline/search-analysis@5.0.0

## 4.19.0

### Patch Changes

- Updated dependencies [ff1c416]
- Updated dependencies [ff1c416]
  - @byline/core@4.19.0
  - @byline/search-analysis@4.19.0

## 4.18.0

### Minor Changes

- Added provider-neutral field-scoped full-text search queries with client pass-through
  
  Fixed the admin list pager so page changes scroll back to the top

### Patch Changes

- Updated dependencies
  - @byline/core@4.18.0
  - @byline/search-analysis@4.18.0

## 4.17.0

### Minor Changes

- added singleton document resources — a single named document slot with its own schema, lifecycle, typed client handle, and admin editor
  fixed dirty-state loss on failed form saves and corrected restore confirmation copy for single-status workflows

### Patch Changes

- Updated dependencies
  - @byline/core@4.17.0
  - @byline/search-analysis@4.17.0

## 4.16.0

### Minor Changes

- Analytics

### Patch Changes

- Updated dependencies
  - @byline/core@4.16.0
  - @byline/search-analysis@4.16.0

## 4.15.0

### Minor Changes

- added scheduled publication — arm, suspend on edit, re-confirm, and an operational admin queue — driven by a new in-process recurring-task scheduler
  added the MySQL scheduler adapter so both canonical adapters pass the shared conformance suite unchanged

### Patch Changes

- Updated dependencies
  - @byline/core@4.15.0
  - @byline/search-analysis@4.15.0

## 4.14.1

### Patch Changes

- fixed the admin dashboard showing a zero total for collections with stats turned off, and pinned the admin menu drawer so it stays in view while the admin area scrolls
- Updated dependencies
  - @byline/core@4.14.1
  - @byline/search-analysis@4.14.1

## 4.14.0

### Minor Changes

- added admin dashboard collection groups — an ordered `AdminConfig.collectionGroups` registry that collections join by key via `CollectionAdminConfig.group`, boot-validated and additive (omit it and the dashboard is unchanged)
  fixed the dashboard showing collections the administrator cannot read, which previously rendered every status tile as zero and was indistinguishable from an empty collection

### Patch Changes

- Updated dependencies
  - @byline/core@4.14.0
  - @byline/search-analysis@4.14.0

## 4.13.1

### Patch Changes

- fixed **`@byline/richtext-lexical`** inline-image previews serving a stale URL in the editor after an upload was re-keyed or regenerated
- Updated dependencies
  - @byline/core@4.13.1
  - @byline/search-analysis@4.13.1

## 4.13.0

### Minor Changes

- added a bundled Thai (`th`) admin interface locale to **`@byline/i18n`**
  fixed the admin route progress bar against TanStack Router's removal of `isTransitioning`

### Patch Changes

- Updated dependencies
  - @byline/core@4.13.0
  - @byline/search-analysis@4.13.0

## 4.12.0

### Patch Changes

- Updated dependencies [ae500fb]
- Updated dependencies [1a1c2d0]
- Updated dependencies [7df2278]
- Updated dependencies [c6ee4b5]
  - @byline/core@4.12.0
  - @byline/search-analysis@4.12.0

## 4.11.2

### Patch Changes

- fixed **`@byline/richtext-lexical`** and **`@byline/ai`** command payload types for lexical 0.49, including an inline-image enter handler that could throw on IME input

  **`@byline/cli`** wire prompt now names the vite.config.ts backup file

- Updated dependencies
  - @byline/core@4.11.2
  - @byline/search-analysis@4.11.2

## 4.11.1

### Patch Changes

- replaced classnames with clsx across all packages, fixing a cold-start vite optimizer error that broke admin modules in cli-installed apps
- Updated dependencies
  - @byline/core@4.11.1
  - @byline/search-analysis@4.11.1

## 4.11.0

### Minor Changes

- released document paths on soft delete so a new document can claim a deleted document's path, enforced live-only in **`@byline/db-postgres`** and **`@byline/db-mysql`**
  soft delete now retains uploaded sources and generated variants; existing installations must apply the numbered native `sql/` upgrade script for their provider

### Patch Changes

- Updated dependencies
- Updated dependencies [540b06f]
  - @byline/core@4.11.0
  - @byline/search-analysis@4.11.0

## 4.10.2

### Patch Changes

- fixed a fresh install failing to hydrate: use-sync-external-store is now installed as a host dependency, and `@byline/i18n/react` is pre-bundled so one <I18nProvider> instance serves the whole admin
  fixed `byline init` reporting an already-merged `vite.config.ts` as complete instead of bringing Byline-owned settings up to date
- Updated dependencies
  - @byline/core@4.10.2
  - @byline/search-analysis@4.10.2

## 4.10.1

### Patch Changes

- fixed `byline init` leaving a fresh TanStack Start app unable to boot, by merging Byline's required Vite settings into an existing `vite.config.ts`
  fixed scaffolded seed and import scripts hanging instead of exiting once their work committed
- Updated dependencies
  - @byline/core@4.10.1
  - @byline/search-analysis@4.10.1

## 4.10.0

### Minor Changes

- added MySQL as a first-class `byline init` / `byline setup` database choice, with per-adapter squashed baselines refused on any occupied database
  pinned `@byline/db-*` exactly to the CLI release carrying its baseline

### Patch Changes

- Updated dependencies
  - @byline/core@4.10.0
  - @byline/search-analysis@4.10.0

## 4.9.0

### Minor Changes

- added portable multilingual search analysis with built-in PostgreSQL and MySQL full-text providers, shared provider conformance, and original-text highlighted snippets
  hardened query analysis against quadratic identifier scanning and preserved SKU/version constituent recall
- 78726f3: Added the built-in MySQL full-text `SearchProvider`, backed by portable
  multilingual analysis, weighted MySQL `FULLTEXT` indexes, driver-owned
  migrations, analyzer-fingerprint enforcement, and the shared provider
  conformance suite. Ranked hits include portable highlighted snippets from the
  stored original body text.

  Documented and wired `@byline/db-mysql` installations to use the real search
  provider instead of a no-op workaround. Fingerprint checks use collection
  metadata rather than scanning indexed documents, and phrase translation now
  emits only the source and expansion-kind variants represented by physical
  matching streams.

### Patch Changes

- Updated dependencies
- Updated dependencies [635c16a]
- Updated dependencies [78726f3]
  - @byline/core@4.9.0
  - @byline/search-analysis@4.9.0
