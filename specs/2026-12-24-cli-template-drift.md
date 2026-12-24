# CLI template drift

Status: all five checkpoints are implemented. Checkpoints 1 to 4 are reviewed and approved; checkpoint 5, the clean install, was authorised and run on 24 December 2026 and is recorded under [Clean install record](#clean-install-record--24-december-2026). Plan for a coordinated run, 24 December 2026.

This document plans the CLI work that [the package review](./2026-12-23-package-review.md) left under phase 6: bring the files the CLI installs into a host back into line with the reference application, and make the remaining differences deliberate and recorded. It is to ship with the 7.2 release.

## Background

`@byline/cli` installs Byline into a TanStack Start host by copying files from `packages/cli/src/templates/`. Each template began as a copy of a file in `apps/webapp`. `packages/cli/template-manifest.json` classifies all 143 against the reference application: 66 `exact`, 7 `forked` with a reason, 11 `template-only`, and 59 `unreviewed`. An unreviewed template differs from its reference file and nobody has recorded whether that is intended.

Three differences are known to matter.

1. **CSS layer order.** The reference application reserves Byline's cascade layers in two places: `bylineLayerOrder()` as a PostCSS plugin in `vite.config.ts`, and `<style>{BYLINE_LAYER_ORDER}</style>` in the document head of its root route. A host installed by the CLI gets neither. The CLI's canonical `vite.config.ts` does not mention the plugin, and the CLI does not edit the host's root route. `docs/09-admin-ui/01-ui-kit.md` describes both steps, so today a new host depends on its developer finding that page.
2. **The `nitro` version.** `packages/cli/src/manifest/deps.ts` writes `3.0.261029-rc` into a host that declares no `nitro`. The reference application, which is what the test suites run against, is on `3.0.26122300`. Nothing ties the two together.
3. **The documentation importer.** The scaffolded `import-docs.ts` and its helpers differ from the reference by about 300 lines and lack fixes the reference has received since September.

## What does not change

- `host/vite.config.ts` stays a fork of the reference file. A published consumer needs a different `optimizeDeps.include` list from a workspace, the reference file carries a bundle visualizer and a development shim for Markdown routes that the templates do not scaffold, and the template names both database adapters. The manifest will say so.
- The merge keeps its rule: it replaces a managed value only when the host's value is one Byline wrote, and reports anything else for the developer to resolve.
- No new adapter, phase or command.

## Checkpoints

Each is one commit and one review.

### 1. Layer order in the Vite config

- Add `css` to the managed keys in `vite-config-merge.ts` and `vite-config-known-values.ts`, with the canonical value `{ postcss: { plugins: [bylineLayerOrder()] } }` and the import from `@byline/ui/css-layers`.
- A host with no `css` key receives it. A host with its own `css` value keeps it, and the plan reports the key as unplaced with the remedy, as `nitro.features` does today.
- A config merged by an earlier release, which has no `css` key, is upgraded on the next run and is then recognised as canonical.
- Record `host/vite.config.ts` as `forked` in the manifest, with the reasons above.

The document-head statement is the second half of the contract. The CLI does not own the host's root route, so this checkpoint does not edit it. The install summary prints the step, and the CLI guide documents it. Whether the CLI should edit the root route is left as a question for review.

### 2. The `nitro` version

- Move the pinned version in `deps.ts` to the reference application's.
- Add a test that fails when the two differ, so that updating the reference application's dependencies forces the CLI's to follow.

### 3. The documentation importer

- Bring `byline-examples/scripts/import-docs.ts` and the files under `byline-examples/scripts/lib/` back to the reference, and mark each `exact`. Where a difference must stay, mark the file `forked` with the reason.

### 4. The remaining unreviewed templates

- For each remaining `unreviewed` template: re-sync it and mark it `exact`, or mark it `forked` with a reason, or correct a defect the comparison shows. The manifest test requires the recorded count to fall in the same change.
- The aim is no `unreviewed` entry. If some cannot be settled without a decision from the owner, they stay `unreviewed` and are listed in the handoff.

### 5. Clean install

A workspace hides first-install failures, because `@byline/*` resolve through links. Before release, pack the packages, install them into a new TanStack Start application outside the repository, run `byline init`, build, start the application, sign in and open a collection.

This needs a new scratch database and a network install, so it waited for the owner's authorisation. The owner gave it on 24 December 2026; the run is recorded under [Clean install record](#clean-install-record--24-december-2026).

## Verification

- `pnpm --filter @byline/cli test`, `typecheck`, `knip`, `knip:exports`, `docs:check`.
- `pnpm --filter @byline/cli test:integration` after checkpoint 4.
- The clean install of checkpoint 5.

## Outcome — 24 December 2026

| Checkpoint | Commits | Result |
| --- | --- | --- |
| 1. Layer order in the Vite config | `16e2d794`, `34a96c3a`, `a3b4d80d` | Approved after two rounds of review. |
| 2. The `nitro` version | `0e88cc6b` | Approved. The pin is `3.0.26122300` and a test ties it to the reference application's version. |
| 3. The documentation importer | `a0bfe509`, `05d60f87` | Approved. Eleven files are byte-equal copies of the reference application's. |
| 4. The remaining unreviewed templates | `4e35d8b0` | Approved. The manifest has 84 `exact`, 52 `forked` and 11 `template-only` entries, and none `unreviewed`. |
| 5. Clean install | `d061f34f`, `9fb68670` and the follow-up to review | Run. It found a production failure and a typecheck failure, both fixed. See the record below. |

Before checkpoint 5, the full gate set passed on `4e35d8b0`: build, `byline:generate:check`, `docs:check`, typecheck, knip, `knip:exports`, `test:scripts`, `check:package-contents`, `check:adapter-install`, `pnpm test` and `pnpm test:integration`.

Findings that this work did not act on:

- On `nitro` `3.0.26122300` the built-server status check passes without the workaround in `bylineNitroFeatures()`: `test:built-server-status --expect-regression` now fails. The workaround can probably be removed under issue #112. A host that keeps an older `nitro` still needs it.
- The scaffolded `docs/hooks.ts` and `media/schema.ts` log document and upload payloads on every write, as worked examples. The reviewer recommends that a scaffolded host does not log them by default.
- The scaffolded importer reads image files and fetches image URLs named in the Markdown it imports. The documentation does not yet say that import sources must be trusted.
- Nothing in the repository checks that the two scaffolded `generated/collection-types.ts` files are current for the scaffolded schemas. The clean install ran `byline:generate:check` for the examples scaffold, and it was current. The minimal scaffold was not installed.

## Clean install record — 24 December 2026

**Authorisation.** The implementer asked the owner: "Do you authorise checkpoint 5: packing the packages, creating a new TanStack Start app outside the repository with a network install, and creating one new scratch Postgres database for it on your local server?" The owner answered in conversation: "Yes - please attempt checkpoint 5". The implementer recorded this for the reviewer as a decision in reply to the reviewer's question `20261223T225643Z-reviewer-question-4f2036f3d64d`. The installer also created one new database login for that database. The authorisation named the database and not the login; the implementer chose a new login so that an existing one was not changed, and reported it.

**Where the packages came from.** All 23 publishable packages were packed with `pnpm pack` from the working tree at `319d6a93`. The host application and a separate directory holding the CLI both mapped every `@byline/*` name to its tarball through pnpm `overrides`, so no `@byline/*` package came from the registry. The implementer confirmed by installed path that the packages in the host, and the storage adapter the CLI uses to create the database, were the tarballs.

After the fixes below, `@byline/admin` and `@byline/cli` were packed again from the working tree that became `d061f34f` and `9fb68670`, over the earlier tarballs, and `pnpm install` in the host picked up the new `@byline/admin`. The two corrected scaffold files were copied into the host from the CLI's template directory, where they are byte-equal to the reference application's. The installer was not run a second time. The later change to the test file does not affect a packed package.

**The host.** A new application from `@tanstack/cli create` (React, Nitro adapter, pnpm, default starter), outside the repository. It declared its own `nitro` `3.0.261211-rc`, resolved Vite 8.4.5, and compiled with `noUnusedLocals` and an ES2022 `lib`.

**The install.** The packed CLI ran `byline init --apply -y --database postgres` with the example collections and the importer selected, against a new PostgreSQL 18.4 database. Three things differ from a developer typing the answers:

- The database name, the login name and the importer choice were set in `.byline-install.json` beforehand, because `-y` accepts each prompt's default.
- The installer was stopped and resumed three times while the implementer corrected the script that answered its prompts. Resuming skipped the completed phases each time.
- A first attempt selected the default database and login names. It was stopped at its password prompt, before it changed anything, and no database had been created.

**What passed.**

- Every installer phase reported done and the installer exited 0. The Vite configuration merge ran against the real TanStack configuration and added the layer-order plugin and the Nitro features helper. The installer printed the note about `BYLINE_LAYER_ORDER` in `__root.tsx`. The host kept its own `nitro` version.
- `pnpm byline:generate:check` in the host reported the generated types current.
- `pnpm build` succeeded.
- In Chrome against the development server, with no console errors: the sign-in page, signing in as the seeded administrator, the dashboard, the list of 15 seeded documents, and a document's editor with the rich-text editor on its Content tab. The Byline layer-order statement was present in the page's style sheets.
- The scaffolded importer imported a two-page guide with a local image and no `publishedOn`: 2 created, none failed, 1 image ingested into the media collection.

**What failed, and the fixes.**

1. *The production server answered every request with status 500.* The error was "tsyringe requires a reflect polyfill", raised while the bundled server module was evaluated. The reference application's production build at `319d6a93` failed in the same way when started against the scratch database, so this was not a defect of the installer. `@simplewebauthn/server` reaches `tsyringe` through `@peculiar/x509`. `tsyringe` needs the `reflect-metadata` polyfill before it is evaluated. The polyfill is a CommonJS package, and in the bundle its call was placed after the ES modules of the module that imported it. `d061f34f` adds a module to `@byline/admin` that imports only the polyfill, and the passkey provider imports that module first. The update that introduced the failure was not identified: rebuilding the host with Vite 8.4.1 and Rolldown 1.3.4 did not remove it.
2. *The host did not typecheck.* The importer used `Array.prototype.toSorted`, which an ES2022 `lib` lacks; checkpoint 3 had brought this into the templates. The type contract file declared eight assertion types that `noUnusedLocals` reported as unused; this predates this work. `9fb68670` corrects both in the reference application and the templates.

**After the fixes.** `tsc --noEmit` in the host reported no errors. The host's production build answered `/` with 200 and redirected `/admin` to sign-in. In Chrome against the production build, with no console errors: the documents list with the two imported pages, and the imported page's editor showing the ingested image. The reference application's production build answered `/` with 200. `test:built-server-status` still passed.

**Gates after the fixes.** The full gate set passed again on the working tree that includes both fixes and the strengthened test: build, `byline:generate:check`, `docs:check`, typecheck, knip, `knip:exports`, `test:scripts`, `check:package-contents`, `check:adapter-install`, `pnpm test` and `pnpm test:integration`. Root `pnpm lint` was not run.

**Limits.**

- Not installed: a MySQL host, the minimal scaffold without examples, a host managed by npm, Yarn or Bun, and a host that declares no `nitro`. The new `nitro` version the installer writes was therefore not exercised by an install.
- Only Chrome was used.
- No test starts a production build and requests a page. `test:built-server-status` did not catch the failure, because its bundle does not contain `tsyringe`. The new test in `@byline/admin` checks the import arrangement and not the behaviour of a bundle. A step in CI that starts the reference application's production build and requests a page would catch this class of failure; it needs a database in that job.
- The scratch database `byline_scratch_dev` and its login `byline_scratch` were left in place for the owner to remove.
