# Byline package review, 23 December 2026

**Status:** Consolidated review and agreed work order. Phases 1 to 3 are implemented on `develop`; the table below and the outcome notes under each phase say what was done. Baseline `fe672e62` (7.1.3 plus one webapp fix).

This document merges two independent reviews of all 27 packages. The first pass sampled implementation paths, tests and package contents, and ran the unit and database integration suites. The second pass assigned ten reviewers to package clusters and re-checked the first pass's claims. The work order in section 1 follows the first reviewer's sequencing of the combined findings.

**Recommendation.** Run a stabilisation and housekeeping phase before the next major feature. Keep each phase independently testable and releasable. The underlying architecture is sound and should be preserved.

**How to use this document.** This is the master stabilisation roadmap. Write a small implementation plan for each phase when work on it begins, and split a phase into several separately testable changes where its items are independent, as in phase 2. Each plan records its acceptance criteria, regression tests, compatibility implications and completion status. Update the status column in section 1 as phases complete. The scope is fixed: new findings go to the issue tracker, not into this work order.

Each finding carries an evidence label:

- **verified** — re-read or re-run by the coordinating reviewer.
- **reported** — found by one reviewer with file and line evidence, not independently re-checked.
- **plausible** — rests on a code reading that a named test would settle.

Two security findings are recorded outside this repository and are only summarized in phase 1.

## 1. Work order

| Phase | Work | Priority | Status |
|---|---|---|---|
| 1 | Fix both security findings and coordinate disclosure | Immediate | Done, reviewed and approved (`fe672e62..46d69c55`) |
| 2 | Fix confirmed correctness bugs | High | Done, reviewed and approved (`46d69c55..546650c2`), except four items that need a decision (see phase 2 outcome) |
| 3 | Verify the outstanding browser findings and fix accessibility issues | High | Done, reviewed and approved (`546650c2..fff0e7ac`; see phase 3 outcome) |
| 4 | Correct documentation | High | Done, reviewed and approved (`c605183a..fff0e7ac`), except the status lines on older specs (see phase 4 outcome) |
| 5 | Remove the database adapters' dependency on admin | Medium | Done, reviewed and approved (`704579c6..d7e834f1`; see phase 5 outcome) |
| 6 | Clean published packages, build output, dead code and CLI template drift | Medium | Delivered scope reviewed and approved (`fff0e7ac..cbfd1060`); template changes and most dead code remain (see phase 6 outcome) |
| 7 | Consolidate sorting contracts and fix pagination inconsistencies | Medium | Done, reviewed and approved (`7955efad..d7e834f1`), except the two compatibility decisions (see phase 7 outcome) |
| 8 | Begin portable search | Next feature phase | Not started |

### Phase 1. Security

1. **Patch paths can write outside the document.** Verified by reproduction against built core. One server function is affected, and it requires an authenticated editor. The fix belongs in core's path parser and patch engine, with regression tests in core and at the host validator.
2. **A stored file's location is not constrained when a document is saved.** Verified in the schema; the consequences are operator-triggered and plausible. The fix is a validation rule in core and a containment check in the local storage provider.

Decide the disclosure approach before publishing the fixes: whether to publish a security advisory, and how the release reaches downstream hosts, which upgrade unattended. Keep the implementation details, reproduction steps and regression-test descriptions out of public commits, issues and release notes until the coordinated release. Ship both fixes in one patch release.

### Phase 2. Confirmed correctness bugs

| Area | Finding | Where | Evidence |
|---|---|---|---|
| Search | MySQL ignores `operator: 'all'` and `minimumShouldMatch` when a query mixes Han and Latin text. The Han bigram fallback is ORed against the whole concept clause. PostgreSQL scopes the fallback to the overlapped concepts. Add the mixed-script case to conformance with the fix. | `packages/search-mysql/src/mysql-search-provider.ts:339` | verified (generated SQL, not run on MySQL) |
| Localisation | The editor read falls back to a literal `'en'` when the URL has no locale, while the form labels and saves use the configured default content locale. On an installation whose default is not `en`, opening a document would show localized fields empty. The list and both history functions have the same literal, and so do `getDocumentById` and `getDocumentByPath` in both adapters. | `packages/host-tanstack-start/src/server-fns/admin-document-presentation.ts:75`, `collections/list.ts:165`, `collections/history.ts:56`, `singletons/history.ts:33` | verified (code); not browser-tested |
| Localisation | `Accept-Language: fr, *;q=0.1` resolves to the default locale, because one tag the matcher rejects discards the whole list. The cookie match is also case-sensitive while the header match is not. | `packages/i18n/src/resolve.ts:54`, `:79` | verified (code); reproduced by two reviewers |
| CLI | `byline init` halts with exit 1 when the user declines the examples, because the seed-docs phase reports `blocked` from `detect` before its own "examples not installed" branch can run. | `packages/cli/src/phases/seed-docs.ts:15` | verified (code); reproduced |
| CLI | The env phase rewrites `.env` and `.env.local` from a lossy parse whenever any key is missing. Comments, `export` lines, lowercase keys and multi-line values are lost, and inline comments are folded into values. | `packages/cli/src/phases/env.ts:154`, `:222` | verified (code); reproduced |
| Rich text | Cmd/Ctrl+K stores a link node whose `attributes` is the string `"https://"`, because the shortcut dispatches a string cast to `LinkAttributes` and the handler skips validation. | `packages/richtext-lexical/src/field/plugins/toolbar-plugin/index.tsx:562` | verified (code); serialization reproduced headlessly |
| Rich text | The table menu's "Insert N rows" inserts one row. The column handler beside it loops over the selection. | `packages/richtext-lexical/src/field/extensions/table/table-action-menu-plugin/index.tsx:344` | verified |
| Rich text | The toolbar's link button tests offsets instead of `isCollapsed()`, so a selection spanning two paragraph starts does nothing. The inline-code button is labelled "Insert code block". The table modal accepts fractional counts (`2.5` yields three rows). | `toolbar-plugin/index.tsx:631`, `:836`; `table-plugin/table-modal.tsx:43` | reported |
| Uploads | GIF uploads are recorded with `imageFormat: 'svg'` and no dimensions. `core/src/image/` has no tests. | `packages/core/src/image/image-processor.ts:52`, `:67` | verified |
| Uploads | `uploadField` rewraps every create failure, including validation and permission errors, as a database error. Upload fields are resolved by bare leaf name, so two blocks that each declare `file` share the first one's configuration. | `packages/core/src/services/field-upload.ts:162`, `:603` | reported |
| Uploads | S3 treats any 404 as "not found", so a misconfigured bucket reads as a missing file. | `packages/storage-s3/src/s3-storage-provider.ts:268` | reported |
| Populate | A relation target is marked as a cycle whenever it was already visited in the request, including sibling rows in the same list read. Listing A and B where A relates to B returns a `_cycle` stub in place of B. | `packages/core/src/services/populate.ts:451` | verified (code); reproduced |
| Hooks | `beforeUpdate` and `afterUpdate` receive the document envelope from update and restore, and bare fields from copy-to-locale and delete-locale. A hook that reads `originalData.path` gets `undefined` on the latter two. | `packages/core/src/services/document-lifecycle/copy-to-locale.ts:136`, `delete-locale.ts:101` | reported |
| Patches | Patches restructure non-array fields silently: `array.insert` on a text field replaces it with an array, and `array.remove` on a missing path creates one. This needs two separate checks. An unresolved path must be an error, which phase 1 introduces. A resolved path must also be compatible with the operation: array operations only on array fields, block operations only on blocks fields. Rejecting unresolved paths alone does not stop an array operation that targets a valid text field. `array.insert` and `array.move` also do not clamp indices, while `block.move` does. | `packages/core/src/patches/apply-patches.ts:248` | verified |
| Analytics | Two limits act on the percent-encoded path and must be fixed together. The 1,024-byte body cap rejects ordinary page views when the path is a long non-Latin slug, because the agent sends the encoded path and the full referrer; the server uses only the referrer's host. Separately, paths are stored percent-encoded and capped at 512 code points of the encoded form, which is about 56 Thai characters and can cut mid-escape, so distinct long URLs are counted as one. Fixing ingestion alone would admit those events and then aggregate them together. Send only the referrer origin, decode before applying the storage cap, and reject control characters. | `packages/analytics/src/analytics.ts:90`, `packages/analytics/src/normalize.ts:44`, `packages/analytics-agent/src/index.ts:135` | body cap verified (code) and reproduced; storage cap reported |
| Analytics | `rebuildDay` for a day older than raw-event retention deletes aggregate rows and recomputes them from events that no longer exist. | `packages/analytics/src/analytics.ts:199` | verified (code) |
| Storage | `LIKE` wildcards are not escaped in `$contains` or the list quick search in either adapter. Searching `100%` matches any value containing `100`. | `packages/db-postgres/src/modules/storage/storage-queries.ts:2355`, `:2836`; MySQL `:2452`, `:2931` | verified |
| Storage | The PostgreSQL pool has no `'error'` listener. An idle client failure would raise an unhandled event. | `packages/db-postgres/src/index.ts:148` | verified that no listener exists; the crash is plausible |
| Host | `preview/disable.ts` is documented as needing no authentication so that a lapsed session can clear its cookie, but it carries the session middleware. Decide which is intended. `getCollectionDocumentVersion` discards the document id, so a version id from another document in the same collection loads in the diff modal. | `packages/host-tanstack-start/src/server-fns/preview/disable.ts:24`, `collections/get.ts:264` | verified |
| AI | An invalid `AI_DEFAULT_PROVIDER` makes one configuration path throw while the policy path treats it as a fallback, so the panel is offered and every run fails. Provider exceptions are reduced to a generic error and the cause is never logged. | `packages/ai/src/config/ai-config.ts:72`, `assist/execute.ts:203` | reported |

#### Phase 2 outcome

Fixed and committed on `develop`, each with regression tests: the SQL `LIKE` escaping and the PostgreSQL pool listener, the admin default content locale and the version read's document check, the five rich text items (and the same selection test in the floating toolbar), both CLI items, both i18n items, both analytics items, both AI items, the MySQL mixed-script search predicate, GIF metadata, coded upload failures and the S3 missing-bucket case. The patch item was fixed in phase 1.

Compatibility notes from these fixes:

- Analytics rows written after this change store decoded paths. Rows written before it stay percent-encoded, so one non-Latin page appears under two strings across the upgrade. The daily aggregates built before the upgrade keep the encoded form too, so a report that spans the upgrade shows such a page as two entries with split counts. There is no backfill.
- `AI_DEFAULT_PROVIDER` with an invalid value now disables the assistant and logs why, where it used to fall back on one path and throw on the other.
- With `minimumShouldMatch`, the MySQL search provider now also applies the query's operator, as the PostgreSQL provider does.
- `byline setup` and `byline doctor` now treat `KEY=""` and `KEY= # comment` as missing, the same as the env phase.
- A key declared more than once in an env file is read by its last declaration, as it is when the file is loaded.
- The AI assistant's failure log records the error's class name, status, code and request id. It never records the provider's message.
- Both SQL adapters use the installation's default content locale for `getDocumentById`, `getDocumentByPath` and `findDocuments` when the caller names no locale. On an installation whose default is not `en`, a direct adapter read that named no locale used to return English.

Left unchanged, because each is a contract decision rather than a defect with one obvious fix:

| Item | Why it was left | Recommendation |
|---|---|---|
| Populate marks any already-read target as `_cycle`, including sibling rows of one list read | The request-wide visited set is deliberate: it is also the re-read guard that `afterRead` hooks rely on. Telling a true cycle from a repeat needs per-leaf ancestry, and a repeat cannot simply reuse the earlier document because each leaf may carry its own `select`. | Design it as its own change: track ancestry for the `_cycle` stub and fetch repeats again within the read budget. |
| `beforeUpdate` and `afterUpdate` receive a document envelope as `originalData` from update and restore, and bare fields from copy-to-locale and delete-locale | Either direction changes what existing hooks read. The fields guide's own example reads `originalData.files`, which is the bare shape. | Decide the one shape, then change the other callers and the guide together in a minor release. |
| `preview/disable` carries the session middleware while its comment and the client SDK guide say it needs no authentication | The middleware arrived with the session renewal work, so it may be deliberate. | Decide which is intended and correct the other. |
| Upload fields are resolved by leaf name | A unit test pins selection "by its unique upload leaf", so this is the current contract. Resolving by path changes the upload server function's input. | Take it with the uploads follow-up work. |

The adapters' own `locale = 'en'` parameter defaults in `getDocumentById`, `getDocumentByPath` and `findDocuments` were also left. Every caller in the client passes a locale, and an adapter has no access to the content locale configuration.

### Phase 3. Browser verification and accessibility

**Verify in a browser, then fix what is confirmed.**

- **A required rich-text field may pass when cleared.** The rich-text validator is wired only into a memo that is never called (`packages/richtext-lexical/src/field/editor-component.tsx:80`), and core's required check treats only `null` or `''` as empty.
- **A consent-gated analytics script may never run.** React does not execute a `<script>` rendered on the client. With `<AnalyticsAgent/>` mounted after consent, collection might not start until a full page load. If it does run, re-granting consent counts the page twice, because the standalone build keeps its state in a per-evaluation scope. The recount was reproduced against the built script by both reviews; it is one extra view per revoke and re-grant, after the ten-second dedupe window.
- **Coded errors may not be recognized after client-side navigation.** `getCollectionDocument` tests `err instanceof BylineError`, but the browser rebuilds server errors as a different class (`packages/host-tanstack-start/src/server-fns/collections/get.ts:255`).
- **Save may stay disabled after a mount-time write.** `form-renderer.tsx:276` keeps `hasChanges` in a state snapshot subscribed from a parent effect. `useFormMeta()` already solves this and has no callers.
- **DatePicker "Cancel" does not cancel.** Day and time clicks emit the change immediately, and the widget cannot show an error state because `error={false}` is hard-coded (`packages/ui/src/widgets/datepicker/datepicker.tsx:233`, `:286`). This widget feeds scheduled publication.

**Accessibility.**

- **Eleven icon buttons use `arial-label`** and have no accessible name: five in admin (`document-actions.tsx:497`, `:554`, `:645`, `:759`; `blocks-field.tsx:451`), four rich-text modal close buttons, and two in the datepicker. Verified. The rich-text ones also hard-code English. In the datepicker the calendar button receives the clear button's label, so it needs its own.
- **The block-type picker cannot be operated by keyboard** when a blocks field offers more than one type (`packages/admin/src/fields/blocks/blocks-field.tsx:463`). Reported.
- **The document actions menu trigger has no accessible name**, and six modals autofocus a hidden button labelled with the untranslated literal `no action`. Reported. One shared confirm modal would fix this and five of the misspelt labels.
- **The drawer has no accessible name** and no prop to set one; Modal already solves this. The table cell menu trigger and the copy button are icon-only with no name. Reported.

Use `aria-label`, assert names by role in component tests, and add every new admin key to all bundled locales.

#### Phase 3 outcome

Each browser finding was checked in Chrome against the reference application before it was changed, and again afterwards. All but one were reproduced; the table says which. There is no automated browser suite, so these checks were manual.

| Finding | Result in the browser | Fix |
|---|---|---|
| Required rich text passes when cleared | Confirmed. An untouched empty field was caught; a field that was filled, saved and then cleared saved successfully. | Core's required check treats a rich text document with no content as missing. |
| Consent-gated analytics script never runs | Confirmed. A script that React creates in the browser is added to the page and never fetched. | The component renders the script only on the server and adds it to the document itself on a client mount. The agent keeps its state per document, so a second evaluation neither installs twice nor recounts the page. |
| Coded errors after client-side navigation | Confirmed. A missing document showed the unexpected error screen after client-side navigation and the not-found page on a full load. | The document read and the route error screen test the error's code, through one helper, on both sides of the transport. |
| Save disabled after a mount-time write | Not reproduced in the reference application, which has no field that writes while mounting. | Fixed from the code: the form chrome reads its change state through `useFormMeta`. Save was checked to enable and disable correctly afterwards. |
| DatePicker "Cancel" does not cancel | Confirmed. | Cancel reports the value the picker opened with. The picker can show an error state. A serialized initial value is converted to a date; without that, picking a time before a day threw. |
| Misspelt `aria-label` on eleven icon buttons | Confirmed. | Corrected, with translated labels in all eight locales for the admin ones. |
| Block-type picker not keyboard operable | Confirmed. | The cards are buttons with a tab stop and respond to Enter and Space. |
| Document actions trigger unnamed; hidden `no action` buttons | Confirmed. | The trigger is named. The eleven hidden buttons are removed; initial focus goes to the close or cancel control. |
| Drawer, table cell menu trigger and copy button unnamed | Confirmed from the code; the table trigger was checked in the browser. | The drawer is named by its header's heading or by an `ariaLabel` prop. The other two carry labels. |

The phase 2 rich text fixes were also checked in the browser: the link shortcut, the table size dialog rejecting a fractional count, and inserting as many rows as are selected.

Not done, and worth a follow-up:

- The shared confirm modal suggested above was not built. Each dialog was corrected where it stands.
- The rich text editor's own labels are English only. That includes the table cell menu trigger and the four modal close buttons corrected here.
- Cancelling the link dialog that the link shortcut opens leaves a link with an empty address on the selected text. Observed, not changed.
- The style rules for the removed hidden buttons remain in four CSS modules.
- The inline code tooltip was not checked in the browser, and no check was made in Firefox or Safari.

### Phase 4. Documentation

Section 4 lists the drift by document. The priorities are:

- **SDK sorting.** Both SDK documents teach string and array sorts that the types do not accept, and list `status` as sortable. Use `sort: { publishedOn: 'desc' }`.
- **SDK examples that do not compile.** The `pgAdapter` examples omit required arguments and the construction example omits `requestContext`.
- **Authentication recipes.** Three `beforeRead` recipes use actor fields that do not exist.
- **Compatibility limitations.** MySQL does not implement re-anchoring; `richText` length limits are documented and not enforced; the standalone analytics script behaves differently from the imported module.
- **Stale design notes.** `packages/client/DESIGN.md` is an April snapshot linked as current.

Compile representative SDK snippets against the generated types so that drift is visible.

#### Phase 4 outcome

Every row of section 4 was checked against the code and corrected, except the last: the status lines missing from about 45 older specs were not added, because each needs a judgement about a past piece of work. All the reported drift was real. Three items were worse than reported and are now documented as current behaviour, without a code change:

- `sort` reads only its first key, and an unknown key (or `status`, or `path`) falls back to `created_at` descending without an error.
- `HistoryOptions.order` is accepted and ignored by both adapters.
- `beforeUpdate` receives `originalData` as a document envelope on an ordinary update, a patch update and a restore, and as bare field values on copy-to-locale and delete-locale. This is the second of the four open decisions above.

`packages/client/DESIGN.md` was cut from about 700 lines to a short design note. The path grammar document now states the patch path rules, as the phase 1 review asked. Two code comments repeat the drift and were left alone: the `SortSpec` comment in `packages/core/src/@types/query-predicate.ts` and the `HistoryOptions` comment in `packages/client/src/types.ts`.

### Phase 5. Remove the adapters' dependency on admin

Both storage adapters depend on `@byline/admin` at runtime for repository interfaces and row types, two error factories (`ERR_ADMIN_USER_VERSION_CONFLICT`, `ERR_ADMIN_ROLE_VERSION_CONFLICT`) and four passkey validators. Nothing breaks at runtime: the server-side entry points load in Node without requesting React, UI or CSS modules. The cost is install weight and a confusing dependency graph, since an adapter install pulls in twelve CodeMirror packages, the diff viewer and a React peer dependency.

Current direction:

```text
db-postgres ──┐
              ├── admin ── UI and editor dependencies
db-mysql ─────┘
```

Target:

```text
db-postgres ──┐
db-mysql ─────┼── auth (server-safe contracts)
admin ────────┘
```

1. Investigate a dedicated `@byline/auth` subpath for these contracts first, preserving that package's independence from core and React.
2. If the administrative repository contracts prove too broad for auth, use a small independent contracts package.
3. Have `@byline/admin` re-export the existing public interfaces so nothing downstream changes.
4. `db-conformance` then needs admin only for its service-level suites.

**Acceptance test.** Pack each database adapter, install the tarball on its own into an empty project, and assert that `@byline/admin` and its editor dependencies (CodeMirror, the diff viewer, React) are absent from the production dependency graph. Run this in CI so the dependency cannot return.

Do not split the whole admin package at this stage. This work matters more if a further database adapter, a headless deployment or a hosted installation goes ahead.

#### Phase 5 outcome

The first option worked. The repository interfaces and row types, the `AdminStore` bundle, the admin user and role error modules, and the four passkey storage checks moved to a new entry, `@byline/auth/admin-store`. That entry imports nothing from core, React or a database driver. The files in `@byline/admin` remain as re-exports, so every existing import path still resolves and each error class has one definition. Both adapters now import from `@byline/auth/admin-store`, list `@byline/auth` as a dependency, and keep `@byline/admin` only as a development dependency for their tests.

There are two acceptance tests. `scripts/check-adapter-install.mjs` (`pnpm check:adapter-install`, run in CI after the package build) packs each adapter with every `@byline` package it depends on, installs only those tarballs into an empty project with production dependencies, fails if the installed tree holds the admin interface, the UI kit, the rich text package, React, Lexical, a CodeMirror package or the diff viewer, and imports the adapter's root and `/admin` entry points from the installed copy. PostgreSQL installs 41 packages and MySQL 36, from `@byline/auth`, `@byline/core` and the adapter. The check was confirmed to fail when a package that is installed is added to the forbidden list. An earlier version of this section said a tarball install could not run before a release; that was wrong, because unpublished sibling packages can be packed and installed as tarballs. The faster test, `scripts/adapter-dependency-graph.test.mjs`, walks the production dependency graph from each adapter through the workspace manifests and fails if it reaches `@byline/admin`, `@byline/ui`, the rich text package, React, a CodeMirror package or the diff viewer. It also fails if adapter source imports `@byline/admin`, or imports a `@byline` package the adapter does not declare. It runs under `pnpm test:scripts`, which CI already runs. It failed before the change and passes after it.

`db-conformance` still depends on `@byline/admin`, for its service-level suites.

### Phase 6. Packages, build output, dead code and CLI templates

- **Package contents.** Twenty of 23 publishable packages ship test files: 736 paths, with core 186, cli 146, admin 95 and the host 86. Both reviews counted the same figures from local build output; the published tarballs were not fetched. Add negated globs for tests, stories and test helpers to each `files` array, and add a CI check that packs each package. Retain intentional fixtures, installer templates, CSS sources and migrations.
- **Stale build output.** `tsc` builds never clean `dist`, so files from deleted sources remain in core and the CLI. Clean before each build.
- **Dead code.** About 30 unused modules and roughly 1.6 MB of sample images in rich text and UI, including the tracked `caretFromPoint.bak`; `core/src/utils/utils.general.ts` (266 lines, no importer); unused type guards in `@types/store-types.ts`; an unused Gemini schema; nine `eslint-disable` comments in a Biome-only repository; about 30 admin translation keys with no reference in source. Some UI modules are shared with the sibling kit, so delete on both sides or record them as kept.
- **Dependencies.** `dotenv` is a runtime dependency of core used only by test setup.
- **CLI template drift.** Of 143 template files, 73 differ from the reference application and only four are pinned. Two drifts already matter: the scaffolded docs importer lacks a fix the application received in September, and the template `vite.config.ts` omits `bylineLayerOrder()`. The pinned `nitro` version written into new hosts is behind the reference application. Add a manifest test that classifies every template as exact, transformed or forked with a reason, and fails on an unlisted file.
- **Local testing.** Only `packages/db-mysql/.env.test.example` carries `allowPublicKeyRetrieval=true`; the search and analytics MySQL examples omit it, and the testing guide says to copy them as they are. The first pass hit `PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED` on the root integration command for this reason.
- **Specs.** About 45 of 86 documents in `specs/` have no status line.

#### Phase 6 outcome

Done:

- **Package contents.** Every publishable package's `files` array excludes `**/*.test.*` and `**/*.stories.*`. The 23 packages now ship no test or story file, except the two tests that belong to the documentation importer the CLI scaffolds into a host, which the CLI re-includes on purpose. `scripts/check-package-contents.mjs` (`pnpm check:package-contents`) packs every package without writing a tarball and fails on a test or story file; CI runs it after the package build. Test helpers compiled into `dist` (for example `test-helper.js` in the adapters and client) still ship, because source files import them by those names and the globs do not match them.
- **Stale build output.** The 16 packages built with `tsc` now empty `dist` first. This exposed an ordering fault: the root `pnpm test` builds each package's dependencies while tests run, and several tests read their own package's `dist`, so a test could find it empty. The `test` task now depends on the package's own build. The application's test task keeps its earlier dependencies, because it does not need a production build of the application.
- **Dependencies.** `dotenv` moved to core's development dependencies.
- **Dead code.** Removed `caretFromPoint.bak`, `core/src/utils/utils.general.ts` and eight `eslint-disable` comments on live code.
- **Local testing.** The search and analytics MySQL test examples carry `allowPublicKeyRetrieval=true`.

- **CLI template manifest.** `packages/cli/template-manifest.json` lists all 143 templates against the reference application: 66 `exact`, 7 `forked` with a reason, 59 `unreviewed` and 11 `template-only`. `packages/cli/src/lib/template-manifest.test.ts` fails on an unlisted template, on an `exact` template that drifts, on a `forked` entry with no reason, and if the `unreviewed` count differs from the recorded number, so reviewing an entry lowers the number in the same change. The reference files are inputs of the CLI test task in `turbo.json`, so a change to one reruns the test instead of replaying a cached pass. `unreviewed` means the file differs and nobody has recorded whether that is intended; the differences sampled were hand edits, so there is no `transformed` class. The 66 exact templates are now pinned, where four were before.

Not done:

- **CLI template drift.** Adding `bylineLayerOrder()` to the template `vite.config.ts` and moving the `nitro` pin were tried and reverted. The CLI recognizes earlier canonical configs by hash and replaces them; changing the template makes the current one a predecessor, which needs a new recorded hash, a test and a clean-install check. That is a CLI release task with its own verification. The docs importer drift is in the same group, and so is reviewing the 59 `unreviewed` templates.
- **Remaining dead code.** The unused rich text and UI modules, the sample images, the unused type guards, the unused Gemini schema and the unreferenced admin translation keys. Some UI modules are shared with the sibling kit and need a decision on each side.
- **Specs.** Done afterwards, on 24 December 2026. The count of about 45 came from a search that recognised one form of status line; most of those documents already stated their status in another form. The 25 that stated none, or stated one that had gone out of date, now carry a dated `Current status` line. Each was written from the changelogs, the issue tracker and the commit history, not from a re-review of the work.

### Phase 7. Sorting contracts and pagination

Preserve the existing permissive sorting and filtering behaviour in the immediate patch releases. Both are pinned by tests as intentional (`parse-where.test.node.ts:231`, `:510`, `:938`). Treat stricter validation as an explicit compatibility decision.

- **One list of sortable document columns.** There are four and they disagree about `path`: the parser (`packages/core/src/query/parse-where.ts:108`) and boot validation (`config/validate-admin-configs.ts:361`) accept it, the host's list defaults mirror them, and both adapters silently substitute `created_at`. Export one map from core and consume it everywhere. Warn on existing `path` defaults before rejecting them.
- **Decide whether unsupported input throws.** `parseSort` uses only the first record key and returns creation order for anything it does not recognize. Unknown `where` fields are skipped, so a misspelt filter returns the whole collection. The strict validator used for `beforeRead` already rejects these.
- **Zero-size pages.** Storage supports `pageSize: 0` as a count-only read. `find` and `findForEdit` divide by page size, giving `Infinity` or `NaN`, which serialize to `null` (`packages/client/src/collection-handle.ts:236`, `:325`). Centralize the calculation and return zero pages with the total.
- **History ordering.** `HistoryOptions.order` is forwarded and ignored. Both adapters always order by `created_at` with no tiebreaker while reporting `updated_at` in the result metadata. Remove the option or implement an allowlist, match the metadata to the SQL, and use the version id as the final key. Add equal-timestamp conformance cases in both directions with a page size of one.

#### Phase 7 outcome

Done:

- **One list of sortable document columns.** `packages/core/src/query/document-sort-columns.ts` holds the accepted names, the names a `defaultSort` or `itemViewSort` may use, and the columns storage can order by. The parser, boot validation, the host's list defaults and both adapters import it. Behaviour is unchanged, with one exception: the parser now looks a name up as an own property, so a sort key such as `constructor` falls back to creation order where it previously produced a non-string order column.
- **Zero-size pages.** `find` and `findForEdit` use `pageCount()` in `packages/client/src/page-count.ts`, which returns zero pages for a count-only read. Both adapters' history queries apply the same rule.
- **History ordering.** Both adapters order history by creation time and then version id in the same direction, and report `created_at` in the result metadata, where they reported the unused `order` argument (default `updated_at`). `HistoryOptions.order` is marked deprecated and still accepted. New conformance cases cover the metadata, a count-only read, and four versions forced to one creation instant paged one at a time in both directions. The tie case fails on PostgreSQL when the version id key is removed.

Left for a decision, as the plan said:

- **`path` as a sort.** It is accepted by the parser and by `defaultSort` validation and orders by creation time. Admin config validation runs before the logger exists, so there is no channel for the warning the plan proposed. Rejecting `path` would fail boot for a host that configures it.
- **Unsupported sort and filter input.** `parseSort` still uses the first key only and falls back silently; unknown `where` fields are still skipped.

### Follow-up phase. The open decisions

The decisions that phases 2 and 7 left open were taken after the work order was complete, and five of the six were implemented for the next minor release. Each was a separate reviewed checkpoint.

| Decision | Outcome |
|---|---|
| `preview/disable` and the session middleware | The middleware was removed. Disabling preview needs no session, as the comment and the guide said. |
| Upload fields resolved by leaf name | Two different upload fields with one name in a collection fail configuration validation, with both declaration paths. The host and core select the field with one resolver in core, which considers upload-capable fields only. Selection by declaration path remains future work. |
| `path` as a sort | Rejected in `defaultSort` and `itemViewSort` at startup, and removed from the type. A request-time sort by `path` is refused only under strict validation. |
| `originalData` hook shape | `beforeUpdate` and `afterUpdate` receive the document envelope, typed as `OriginalDocument`, in every flow. Copy-to-locale and delete-locale give hooks their own copy of the previous field values. Singleton save hooks keep their separate contract of bare field values. |
| Unsupported sort keys and unknown `where` fields | `queryValidation: 'strict'` is available on the server configuration and the client, default `'permissive'`. See [strict query validation](./2026-12-23-strict-query-validation.md). Strict becomes the default in 8.0. |
| Populate `_cycle` on repeated targets | Not implemented. Proposed in [populate ancestry](./2026-12-23-populate-ancestry.md). |

Also fixed in this phase, found in review: a top-level `where: { path: { $in: [...] } }` joined its operand into one string, so the filter failed or matched nothing; it now compiles to a document-column filter with the array intact. The admin list ignores a URL sort, and a configured default sort, that the collection cannot sort by.

Compatibility notes for the release:

- A host whose `defaultSort` or `itemViewSort` names `path` fails at startup. The setting had no effect before.
- A host with two different upload fields of one name in a collection fails at startup.
- A hook that read bare field values from `originalData` on copy-to-locale or delete-locale must read `originalData.fields`.
- History metadata reports `order: 'created_at'` (from phase 7).
- An admin list URL with an unsortable `order` now falls through to the stored preference and the configured default.

Not checked: the downstream hosts that are not on the development machine, for the three startup and hook changes above.

### Phase 8. Portable search

The issues are #6 (structured filtering and facet aggregation), #7 (exact permission-aware pagination) and #77 (mixed-script recall).

1. Fix the MySQL mixed-script defect (phase 2).
2. Specify filtering, facets and permission-aware pagination together. Define which results a reader may see before calculating totals, pages or facet counts. Permission-aware pagination must preserve `beforeRead`, collection permissions and locale visibility, and stay compatible with future non-SQL providers.
3. Establish shared conformance tests. Start with a fixture where all first-page candidates are hidden and later candidates are readable.
4. Extract common implementation logic as the requirements become concrete. `build-index-row.ts` and `errors.ts` are already identical between the two providers.
5. Keep dialect-specific SQL in each provider.

Inputs for the specification:

- The SQL providers silently ignore `where` and `facets`, so a filtered request returns unfiltered results. The client checks the `fieldScope` and `rangeFacets` capabilities and never checks `facets`.
- `SearchQuery` has `collectionPath` or `zone` and no collection list, so a zone search cannot exclude unreadable collections in SQL.
- Restricted searches return `total: hits.length`. This is documented; the gap is that a caller has no signal that more results exist.
- Only PostgreSQL indexes the `facets` JSON; `filters` is unindexed in both, and the index row drops the field type.
- The highlighter re-analyses the full body per hit: 1.6 seconds per hit on a 500 KB body. This matters once attachment text joins the index.
- The PostgreSQL search migrator has no advisory lock; MySQL's has one.

## 2. What to leave alone

- The typed EAV storage architecture and immutable document versioning.
- The existing form context. `form-context.tsx` (1,199 lines) is one coherent store with about 300 lines of interface documentation.
- Separate collection and singleton lifecycles. The singleton side already delegates persistence, merge and the commit guard.
- The database adapters as a whole. No wholesale rewrite, and #115 stays deferred.
- The structure of the admin package, beyond phase 5.
- `ai/src/assistant/session.ts`, `db-types.ts`, `parse-where.ts`, `client/src/types.ts` and `s3-storage-provider.ts`, which are large because they are documented.
- The 809-line table action menu, which is near-verbatim upstream code. Fix its defects in place and keep it comparable with Lexical.

## 3. Refactoring candidates after the work order

None of these blocks the phases above. Sizes are S (hours), M (days).

- **A dialect module per storage adapter, with a drift guard (M).** After stripping comments, 44 of 55 methods in the two `storage-queries.ts` files are identical and 123 of 2,054 lines differ. The differences reduce to seven primitives: result shape, count cast, null ordering, case-insensitive match, locale-chain membership and order, id parameter cast, and raw-row date coercion. A test that diffs the two files against an allowlist makes the existing sameness checkable without reopening #115.
- **Decompose `collection-handle.ts` behind its facade (M).** The read preamble appears eleven times, `findPage` and `findForEdit` are about 85 near-identical lines, and forest assembly is written twice. Move bodies into internal modules that take a `ReadScope` object. `tests/unit/enforcement.test.node.ts` is the safety net.
- **Host collection server functions (M).** They hand-build the lifecycle context ten times and repeat the collection lookup 23 times. The singleton equivalents use the client handle and are half the length.
- **Shared validation schemas for server functions (M).** Most validators are identity functions. Paging and search bounds exist only in route search schemas, which a direct call bypasses.
- **CLI adapter registry (M), before a third adapter.** About 30 adapter switches sit outside the registry.
- **Smaller extractions (S each).** `firstError` and `getErrorCode` are copied into seven and nine admin files and three host files. `replaceFields` and `updateDocumentWithPatches` duplicate about 120 lines. PostgreSQL's fifteen hand-written copy-forward column lists could be generated from the table columns, as MySQL already does. `collection-types.ts` (1,797 lines) is five modules in one.
- **Test profiling.** Native passkey and session-revocation suites account for about three quarters of storage integration time on both engines. Profile fixture login, database setup and the operation under test separately before changing them.

## 4. Documentation drift

| Document | Drift |
|---|---|
| `docs/05-reading-and-delivery/01-client-sdk.md` | String and array sorts (`:212`, `:404`, `:546`); `status` listed as sortable (`:219`); `pgAdapter` examples omit required `collections` and `defaultContentLocale` (`:100`, `:396`, `:491`); the construction example omits `requestContext`; preview disable described as unauthenticated (`:637`); `SortClause` does not exist (`:459`). |
| `docs/10-api-reference/04-client-sdk.md` | String and array sorts (`:455`); `HistoryOptions.order` documented as live (`:269`, `:670`); singleton `restoreVersion` return type (`:166`). |
| `packages/client/DESIGN.md` | A stale April snapshot linked from the guide as current. It calls access control and `$and`/`$or` deferred. Rewrite or retire. |
| `docs/07-auth-and-security/01-authn-authz.md` | Three `beforeRead` recipes use `tenantId`, `departmentIds` and `profileId`, which no actor type has (`:152`, `:195`, `:214`). |
| `docs/03-architecture/01-document-storage.md` | Says locale copy-forward is one round trip (`:281`, `:546`); PostgreSQL issues seven statements. |
| `docs/03-architecture/03-transactions.md` | Names one transaction-aware read (`:108`); there are three. Omits the pinned isolation level and lock-conflict mapping. |
| `docs/04-collections/01-fields.md` | The hook example reads `originalData.files`, which is undefined on an ordinary update (`:623`). |
| `docs/04-collections/03-relationships.md` | `:429` says cycles are detected on the active walk; the code and `:356` say otherwise. |
| `docs/10-api-reference/03-fields.md` | Documents `richText` length limits that are not enforced (`:113`, `:279`). |
| `docs/08-internationalization/04-administering-locales.md` | Describes re-anchoring without noting that MySQL does not implement it (`:54`). |
| `docs/09-admin-ui/01-ui-kit.md` | Says `.infonomic-*` hooks are kept (`:175`); the hooks are `byline-*`. Advertises `useFocusTrap`, which is not exported (`:185`). Says stories are never ported (`:194`); 49 exist. Lists the wrong Button variants (`:39`). |
| `docs/01-getting-started/02-cli.md` | Says every phase is structurally re-detected (`:353`); gives a narrower accepted version range than the code (`:370`). |
| `docs/12-analytics/02-browser-agent-and-consent.md` | The "does not recount" statement holds only for the imported module, not the standalone script (`:204`). |
| `docs/12-analytics/04-storage-rollups-and-operations.md` | "Retained indefinitely" does not hold after `rebuildDay` on a pruned day (`:119`). |
| `docs/05-reading-and-delivery/02-routing-and-api.md` | Says server functions own input validation (`:154`). |
| Package READMEs | `db-postgres` is an 18-line stub; `admin` describes only the server half; `host-tanstack-start` lists a directory that does not exist; `i18n` says two locales ship; `search-postgres` tells operators to drop tables that migration 0002 now repairs in place. `bylineNitroFeatures()` is mandatory and appears nowhere under `docs/`. |
| `AGENTS.md` | Says relation `minItems` and `maxItems` affect generated types; they affect fingerprints only. |
| `specs/` | About 45 of 86 documents have no status line. |

No drift was found in the two rich-text documents or the scheduling documents.

## 5. Per-package review

Each entry gives a verdict, the main findings beyond the work order, and what to preserve.

### core

Verdict: good, with debt concentrated in the patch engine, the zod builder and a few legacy modules.

- Patches restructure non-array fields silently: `array.insert` on a text field replaces it with an array, and `array.remove` on a missing path creates one (`patches/apply-patches.ts:248`). Verified. An unresolved path is only a warning, which the update path discards.
- Restore tolerates schema changes inconsistently (`storage/storage-restore.ts`): a store-type change returns the old value with no warning, and switching a relation to `hasMany` makes strict reads of existing documents throw. Reported.
- `richText` length validation is declared in the types and documented, and never enforced (`schemas/zod/builder.ts:158`). Reported.
- Boot validation does not reject duplicate sibling field names, an unregistered relation target, or a `useAsTitle` naming a missing field. Upload fields are resolved by bare leaf name, so two blocks that each declare `file` share the first one's configuration (`services/field-upload.ts:162`). Reported.
- `uploadField` rewraps every create failure, including validation and permission errors, as a database error (`field-upload.ts:603`). Reported.
- `reorder.ts:28` and `scheduler/scheduled-publication.ts:113` open a read snapshot inside a write transaction, so each holds two pool connections. Reported; the starvation risk is plausible.
- `collection-types.ts` (1,797 lines) is five modules in one and holds runtime code under `@types`. Split behind the existing barrel.
- `dotenv` is a runtime dependency used only by test setup.
- Preserve: the `paths/` grammar, the fail-closed security predicate validator, `field-store-map.ts` and `store-manifest.ts` as shared data, the preflight, hooks-outside-locks and guarded-commit structure, and the scheduler's lease fencing.

### client, generated-types, auth

Verdict: the security pipeline is sound and well tested. The handle is oversized and the documentation has drifted.

- `totalPages` is `Infinity` or `NaN` for `pageSize: 0`, which storage supports as a count-only read (`collection-handle.ts:236`, `:325`). Reported; reproduced by the reviewer.
- `HistoryOptions.order` is forwarded and ignored by both adapters, which always order by `created_at` with no tiebreaker while reporting `updated_at` in the result metadata. Verified by two reviewers.
- Several source comments contradict shipped behaviour, for example that delete removes files when it retains them (`collection-handle.ts:961`).
- The index does not export types and error factories that the reference tells callers to use (`ERR_DOCUMENT_STALE`, `ERR_LOCK_CONFLICT`, `HistoryOptions`).
- The earlier metrics pass counted 21 type suppressions in client source. All 21 are in a compile-only contract test and are justified.
- Preserve: the fail-closed read order, the request-authority binding, the throwing `browser` export condition, and `@byline/auth` as a leaf package.

### db-postgres, db-mysql, db-conformance

Verdict: healthy and carefully commented. No behavioural drift was found in the shared read rules.

- `getDocumentById` and `getDocumentByPath` default `locale = 'en'` although the class holds the configured default.
- MySQL does not implement re-anchoring, and the locale administration guide describes it without a PostgreSQL-only qualification.
- The MySQL engine floor is 8.0.16 in code and four comments say 8.0.14. Twenty-eight comments cite task numbers from a plan that is not in the repository.
- Only `packages/db-mysql/.env.test.example` carries `allowPublicKeyRetrieval=true`; the search and analytics MySQL examples omit it, and the testing guide says to copy them as they are.
- db-conformance has no README. Both adapters implement every optional hook, so there are no capability gaps.
- Preserve: the migration runner's advisory lock and unknown-commit handling, MySQL's `writeDocumentPath`, and the single-connection conformance hook.

### admin

Verdict: good. The forms layer is carefully engineered and heavily tested. Tests pass (406 node, 311 jsdom) and no test files are orphaned.

- The actions menu trigger has no accessible name, and six modals autofocus a hidden button labelled with the untranslated literal `no action`.
- Five hard-coded English strings bypass translations. All eight locale bundles are key-complete at 733 keys; about 30 keys have no reference in source.
- Seven form-context members have no caller outside tests but are public through `./react`.
- The vendored argon2 was compared with upstream at its recorded commit and differs only in the two documented edits.
- Preserve: the submission state machine, the vendoring discipline, and the passkey provider's re-authentication before every mutation.

### host-tanstack-start

Verdict: sound at the session and ability layer, weak at the input boundary.

- `preview/disable.ts` is documented as needing no authentication so that a lapsed session can clear its cookie, but it carries the session middleware.
- `getSingletonRouteDocument` is the only document server function without the session middleware.
- `getCollectionDocumentVersion` discards the document id, so a version id from another document in the same collection loads in the diff modal. Read access still applies.
- `edit.tsx` and the singleton view repeat the same action skeleton in seventeen handlers; the workflow derivations belong in `@byline/admin`.
- Sixteen of the 45 Biome suppressions are one cast per route factory and could be removed with one helper.
- Preserve: the session middleware, server-side actor resolution, and `withDocumentMutationErrors`.

### richtext-lexical and ui

Verdict: the Byline-authored layers (normalization, capabilities, scan, markdown) are clean. The editor UI inherited from the Lexical playground carries defects, dead files and English-only strings.

- The toolbar's link button tests offsets instead of `isCollapsed()`, so a selection spanning two paragraph starts does nothing (`toolbar-plugin/index.tsx:631`).
- The inline-code button is labelled "Insert code block".
- Only the inline image node has a stored-JSON round-trip test. A fixture per custom node would protect persisted content and would have caught the link shortcut defect.
- The drawer has no accessible name and no prop to set one. Modal already solves this.
- `packages/ui` has no component behaviour tests. DatePicker, modal overlay dismissal and `usePagination` are the three that would repay them.
- Preserve: the server-safe `/server` and `/scan` entries, `scanDocument` reusing normalization, the modal overlay logic, and the CSS contract tests.

### cli

Verdict: the file-writing phases are careful and well tested. `env` and `seed-docs` are not.

- The pinned `nitro` version written into new hosts (`3.0.261029-rc`) is behind the reference application (`3.0.261103-rc`). Third-party versions are scattered literals with no check against the application.
- Any generated route file that differs from the current template leaves `routes` permanently pending.
- Five phases report `done` from the state flag alone, although the guide says every phase is re-detected structurally.
- The storage commands' guards are sound.
- Preserve: `lib/planned-writes.ts`, the single-source release policy, and the static evaluation of user configuration.

### search-analysis, search-postgres, search-mysql, search-conformance

Verdict: clean and small. PostgreSQL's query translator is the reference the MySQL one should follow.

- The highlighter re-analyses the full body per hit and is quadratic in matches: 1.6 seconds per hit on a 500 KB body. This is fine for articles and a cliff for extracted attachment text.
- The PostgreSQL search migrator has no advisory lock; MySQL's has one. MySQL's statement splitter breaks on a semicolon inside a comment.
- Reindex and upsert take locks in opposite orders on MySQL. Plausible deadlock; a two-connection test would settle it.
- search-conformance is private, although the native-provider guide invites external providers.
- Index and query analysis agree by construction, and the fingerprint enforces it.

### storage-local, storage-s3, storage-conformance, extraction-conformance

Verdict: high quality.

- S3 treats any 404 as "not found", so a misconfigured bucket reads as a missing file (`s3-storage-provider.ts:268`).
- S3 `move` is copy then delete with no report when the delete fails; the local provider reports the committed destination.
- The default S3 public URL is an AWS address even when a custom endpoint is configured.
- Neither conformance suite covers generated keys, `exists`, delete idempotency or an abort after the first chunk.

### analytics packages

Verdict: small, single-purpose and healthy. Raw IP addresses are absent from every store and log type.

- The MySQL analytics migrator releases a lock it may not hold.
- Conformance never exercises downloads, cross-cursor stitching of paths and referrers, or a rebuild after deletion.

### i18n

Verdict: healthy.

- `Accept-Language: fr, *;q=0.1` resolves to the default locale, because one tag the matcher rejects discards the whole list (`resolve.ts:79`). Verified in code; reproduced by two reviewers. Browsers rarely send `*`.
- The cookie match is case-sensitive while the header match is not.
- All eight admin bundles load eagerly even when one locale is configured (about 110 kB gzipped of JSON). This is #15.
- The README says two locales ship.

### ai

Verdict: careful and well tested. `assist` (server executor) and `assistant` (browser panel) are both live; neither is leftover from the per-field design.

- An invalid `AI_DEFAULT_PROVIDER` makes one configuration path throw while the policy path treats it as a fallback, so the panel is offered and every run fails (`config/ai-config.ts:72`).
- Provider exceptions are reduced to a generic error and the cause is never logged.
- The default Anthropic model identifiers are one release behind.
- There is no boundary test or throwing `browser` condition on `./server`; the README says so.

## 6. Verification baseline

The first pass established this baseline on Node 26.13.0 and pnpm 12.11.2 (CI uses Node 22). The second pass did not re-run it.

- **Unit tests.** A selected Turbo run across 15 packages passed all 28 tasks. Test summaries reported 4,840 passes and 12 skips, counting tests repeated in different environments.
- **PostgreSQL integration.** 658 storage, 19 search and 10 analytics tests passed.
- **MySQL integration.** 678 storage, 19 search and 10 analytics tests passed.
- **Total integration.** The six serial suites passed 1,394 tests. The root integration command did not complete because of the MySQL connection option described in phase 6; the suites were run separately with the CI loopback setting.
- **Other gates.** The docs checker passed 76 documents and 926 links. Knip, the export baseline and the generated-type check passed.

The second pass added: admin unit tests passed in both modes (406 node, 311 jsdom), and 208 core lifecycle, singleton and scheduler unit tests passed.

The export baseline has 1,248 accepted entries. A passing delta check does not show which public APIs downstream applications use.

## 7. Not covered

The second review used no integration test, database, object store or browser; the integration results in section 6 come from the first review. Neither review verified browser behaviour, live object storage, client and CLI integration, or published consumer upgrades. The following were not read in the second review:

- **core:** `db-types.ts` in full, `verified-read.ts`, the search-document and markdown services, the counter services, most of `extraction/`.
- **admin:** the analytics dashboard components, the JWT session provider, the rate limiter, the repositories, `forms/view-state/`, the relation picker and upload widgets.
- **host:** the admin shell beyond collection edit and list, the sign-in and passkey handlers, `serve-uploads.ts`.
- **richtext-lexical:** the inline image extension, the floating link editor, most extensions beyond greps, all CSS.
- **ui:** drag and drop, table, autocomplete, toast, all CSS.
- **cli:** the `wire/` sub-edits and the dialect server configurations.
- **adapters:** the Drizzle schema files line by line, the `sql/` upgrade scripts, most conformance suite bodies.
- **Documentation:** about half the documents were checked by targeted search and not read line by line.
- The published 7.1.3 tarballs were not fetched; package-content counts describe local build output.
