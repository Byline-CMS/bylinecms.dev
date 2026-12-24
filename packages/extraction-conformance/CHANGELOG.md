# @byline/extraction-conformance

## 7.2.0

### Minor Changes

- package review stabilisation: hardened patch paths, stored file locations, filters, locale defaults, accessibility and hooks; added opt-in strict query validation in **`@byline/client`**
  fixed a production build that answered every request with an error (**`@byline/admin`**) and brought the **`@byline/cli`** templates level with the reference application, including the CSS layer-order plugin

### Patch Changes

- Updated dependencies
  - @byline/core@7.2.0

## 7.1.3

### Patch Changes

- scoped **`@byline/richtext-lexical`** editor css so it no longer leaks into host pages, and fixed committed-hook save warnings, translated default workflow verbs and reduced-motion button ripples
- Updated dependencies
  - @byline/core@7.1.3

## 7.1.2

### Patch Changes

- fixed accordion, tabs, checkbox, dropdown and alert behaviour in **`@byline/ui`** and added internal css contracts and `byline-*` hooks across 42 ui modules
- Updated dependencies
  - @byline/core@7.1.2

## 7.1.1

### Patch Changes

- fixed the **`@byline/ui`** DatePicker Month/Year dropdowns opening behind the calendar popover when `--z-index-popover` is above 100
- Updated dependencies
  - @byline/core@7.1.1

## 7.1.0

### Minor Changes

- added editorial block labels (**`block.setLabel`** patch, inline rename in the admin blocks field and AI assistant tree) and `defaultValue` for blocks fields

### Patch Changes

- Updated dependencies
  - @byline/core@7.1.0

## 7.0.0

### Major Changes

- replaced the per-field AI plugins with one **`@byline/ai`** AI Assistant panel beside every document form, gated by a new `ai.use` ability (**breaking**: see the AI assistant upgrade notes)

### Patch Changes

- Updated dependencies [5eb7a47]
- Updated dependencies
  - @byline/core@7.0.0

## 6.16.0

### Minor Changes

- sped up storage list and single-document reads (**`findOne`** skips the count via a new `skipTotal` hint, collection-scoped list reads, single-statement PostgreSQL pages) and exported shared document reconstruction from **`@byline/core`**
  fixed **`@byline/cli`** MySQL setup on mysql2 3.26 by honouring `allowPublicKeyRetrieval=true` on loopback connections

### Patch Changes

- Updated dependencies [eed1676]
- Updated dependencies
- Updated dependencies [b325971]
  - @byline/core@6.16.0

## 6.15.0

### Minor Changes

- kept editor tabs, collapsed items, focus, scroll position and caret across saves and content-locale switches (#97, #98)

### Patch Changes

- Updated dependencies
  - @byline/core@6.15.0

## 6.14.1

### Patch Changes

- fixed **`@byline/db-postgres`** storage status flagging restored databases whose varchar check constraints PostgreSQL re-parsed during dump and restore
- Updated dependencies
  - @byline/core@6.14.1

## 6.14.0

### Minor Changes

- added adapter-owned core storage migrations with journaled `byline storage status`, `adopt` and `migrate` commands for **`@byline/db-postgres`** and **`@byline/db-mysql`**, replacing the cli baseline squash

### Patch Changes

- Updated dependencies
  - @byline/core@6.14.0

## 6.13.4

### Patch Changes

- fixed relation-summary tiles losing item-view fields such as media thumbnails, and list views ignoring `defaultSort`, when a server had not yet loaded the admin config
- Updated dependencies
  - @byline/core@6.13.4

## 6.13.3

### Patch Changes

- fixed toggling a field's `localized` flag (reads convert old rows, saves repair them) and preserved translations by item `_id` across structural single-locale saves
- Updated dependencies [cfdf261]
- Updated dependencies
- Updated dependencies [eb5ba70]
- Updated dependencies [86b0ec4]
  - @byline/core@6.13.3

## 6.13.2

### Patch Changes

- fixed **`@byline/cli`** `byline init` overwriting customized vite settings or crashing when updating them, and reported merges that still need hand edits as manual
- Updated dependencies
  - @byline/core@6.13.2

## 6.13.1

### Patch Changes

- fixed thrown server-function responses reaching the client as 200 under nitro 3 release candidates by disabling srvx fastresponse in **`@byline/host-tanstack-start`** hosts, and pinned nitro 3.0.261029-rc in **`@byline/cli`**
- Updated dependencies
  - @byline/core@6.13.1

## 6.13.0

### Minor Changes

- 5ae6b48: Added provisional extraction provider contracts and source verification. `@byline/core` now exports the provider, result, artifact and page map types, typed failures, the producer hash, the evidence and artifact validators, `decideExtractionWork` and `exclusionState`. `@byline/core/stored-files` adds `readVerifiedSource` and `probeVerifiedSource`, which only expose bytes that match the saved `fileHash`. The new `@byline/extraction-conformance` package tests a provider against the contract. These APIs are provisional: until the contract is declared stable, a minor release may change them, and the changelog will say so. Byline does not yet ship an extraction store, worker, search join or reference driver.
- added provisional extraction provider contracts, verified source reads and the new **`@byline/extraction-conformance`** kit

### Patch Changes

- Updated dependencies [5ae6b48]
- Updated dependencies
  - @byline/core@6.13.0
