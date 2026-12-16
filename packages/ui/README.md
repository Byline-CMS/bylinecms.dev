# @byline/ui

React primitives for Byline CMS, including buttons,
inputs, overlays, icons, and drag-and-drop components. CMS field widgets and
document-editor forms belong to `@byline/admin`.

This package is part of [Byline CMS](https://github.com/Byline-CMS/bylinecms.dev)
— a developer-friendly, open-source headless CMS with versioning, editorial
workflow, and content translation as first-class concerns.

For documentation, the full architecture overview, and getting started
instructions, see the main repository:
<https://github.com/Byline-CMS/bylinecms.dev>.

## Relationship to `@infonomic/uikit`

The foundational surface of this package — the `components`, `icons`, `hooks`,
`lib`, `loaders`, `styles`, `utils`, and `widgets` directories, plus `uikit.ts`
— is shared with [`@infonomic/uikit`](https://github.com/infonomic). The two
kits are kept in step by **porting changes manually, in whichever direction a
change originates**: a change made here is ported upstream, a change made
upstream is ported here. Either copy may be edited directly; neither is the sole
source of truth.

### Sync with @infonomic/uikit

The 42 shared stylesheets each have a `*.contract.ts` describing their parts,
hooks, modifiers, states and variables. A `*.classes.ts` helper uses that
contract and the CSS Module map to build class strings for React. Import
components from `@byline/ui/react`. The contracts and helpers are internal.
Target the stable `.byline-*` hooks in your host’s `@layer overrides`.
For example, set `--avatar-fallback-background` on `.byline-avatar-root`
to customise the initials circle. It defaults to `--surface-item-active`.

The initial port compared the sibling’s `bedd95b` (6.9.1) with `339f643`
(7.1.1) and included the Avatar fix from `24cf577`. Byline started at
`55f66741`. The React output fixture records the Phase 1 commit `ef19ff98`
before the helper migration. It records hooks and module keys per element,
so changes to generated hashes do not affect the comparison.

For the next sync, compare both trees with those revisions, review changes
to each shared component as a unit and update this record. Review these
intentional differences before applying upstream changes.

| Area | Byline convention and verification |
| --- | --- |
| Hooks and layers | Use `byline-` in contracts, CSS and JSX. Preserve the primitives and CMS sublayers and the host’s global hamburger styles. Run the layer and plain-class tests. |
| React hooks | Keep `byline-toast` and `byline-control-button` alongside the helper output. Check the class-output suite and open a toast in Storybook. |
| Internal exports | Export only consumed symbols. IconButton uses Button’s style map. Tests load contracts directly. Omit the sibling’s Astro adapter, CSS and class subpaths, and shared ripple entry. Run both Knip checks. |
| Button and Search | Ripple behaviour follows `@infonomic/uikit` 7.1.2 (`09ef32d`). React handles each press directly, so Byline omits the shared listener and `data-ripple="self"`. Use `ripple={false}` on a Button or `data-ripple="false"` on a surrounding element. Run the ripple tests and check both Search buttons with ripples disabled. |
| Checkbox and Alert | Preserve Checkbox’s row and error spacing, including the `errorText` key, and normal Alert title weight. Check the sizes and variants story and the titled alerts. |
| Modal and popovers | Keep `--z-index-modal` on the backdrop and wrapper. Select, Autocomplete and DatePicker use `--z-index-popover`. Calendar’s month and year positioner sits one level above it (`b0ff30ed`). Run the stacking tests and open nested popovers. |
| Drawer | Keep Base UI’s viewport around the popup, its `display: contents` rule and the `byline-drawer-viewport` hook. Check nested drawers and dismissal. |
| Local components | Preserve `dnd/`, `widgets/image-lightbox/`, the analytics, Byline, passkey and video icons, and Byline’s `react.ts` and `uikit.ts` entry structure. Check the React exports and host imports. |

Run `pnpm --filter @byline/ui test` for source checks, then
`pnpm --filter @byline/ui build` and `pnpm --filter @byline/ui test:css-build`
for compiled contracts, class maps, React output and CSS. Run `pnpm knip`
and `pnpm knip:exports` at the repository root. The guards check this
checkout. Compare the two repositories separately to detect drift.

When adding a regression case, capture the previous behaviour from the
reference build in a separate checkout with the recorder in
`tests/helpers/record-class-output.mjs`. Review and add only the new cases.
Keep the recorded output for existing components intact.

## Storybook

Storybook lets you inspect and interact with the UI primitives without starting
the CMS or a database. The stories are ported from the sibling UI kit and live
beside their components in `src/**/*.stories.tsx`.

After installing the workspace dependencies, run from the repository root:

```sh
pnpm storybook
```

Open <http://localhost:6007>. The preview includes the UI kit's reset, theme,
typography, local fonts, drawer provider, and toast provider. Use the toolbar
to switch between light and dark themes. The accessibility panel runs checks
against the selected story; documentation pages and controls are also available.

Build a static site with:

```sh
pnpm build-storybook
```

The output is `packages/ui/storybook-static/`, which is ignored by Git.
Both commands also work with `pnpm --filter @byline/ui` before the command name.
Port 6007 matches the sibling kit; stop its server before starting this one, or
run `pnpm --filter @byline/ui storybook --port 6008` to use a different port.

Configuration lives in `.storybook/main.ts` and `.storybook/preview.tsx`.
Static preview assets live in `public/`, with font licences beside the fonts.
The preview applies `.byline-ui` to the iframe body so portalled overlays inherit
the same scoped styles as the stories. Story layout uses inline styles and does
not require the web application's Tailwind configuration.

When adding a story, import components from their local source modules and
Storybook types from `@storybook/react-vite`. The package's `typecheck` command
checks stories and configuration; the library build excludes story modules.
Run the static build and inspect changed stories in the browser before merging.

## License

MPL-2.0
