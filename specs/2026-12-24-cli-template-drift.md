# CLI template drift

Status: checkpoints 1 to 4 are implemented and reviewed. Checkpoint 5, the clean install, has not been run and waits for the owner's authorisation. Plan for a coordinated run, 24 December 2026.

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

This needs a new scratch database and a network install, so it waits for the owner's authorisation. It is recorded here so that the release does not go out without it.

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
| 5. Clean install | — | Not run. |

The full gate set passed on `4e35d8b0`: build, `byline:generate:check`, `docs:check`, typecheck, knip, `knip:exports`, `test:scripts`, `check:package-contents`, `check:adapter-install`, `pnpm test` and `pnpm test:integration`.

Findings that this work did not act on:

- On `nitro` `3.0.26122300` the built-server status check passes without the workaround in `bylineNitroFeatures()`: `test:built-server-status --expect-regression` now fails. The workaround can probably be removed under issue #112. A host that keeps an older `nitro` still needs it.
- The scaffolded `docs/hooks.ts` and `media/schema.ts` log document and upload payloads on every write, as worked examples. The reviewer recommends that a scaffolded host does not log them by default.
- The scaffolded importer reads image files and fetches image URLs named in the Markdown it imports. The documentation does not yet say that import sources must be trusted.
- Nothing checks that the two scaffolded `generated/collection-types.ts` files are current for the scaffolded schemas. The clean install should run `byline:generate:check` in the installed host.
