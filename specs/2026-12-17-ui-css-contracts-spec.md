---
title: "CSS contracts for Byline UI"
path: "ui-css-contracts-spec"
summary: "Align Byline’s 42 shared UI modules with the sibling kit’s CSS contracts, class helpers and tests while preserving Byline’s React API and local behaviour."
---

# CSS contracts for Byline UI

Companions:

- [Admin UI](../docs/09-admin-ui/index.md)
- [UI package and exports](../packages/ui/package.json)
- [Layer order](../packages/ui/src/css-layers.ts)
- [CSS layer tests](../packages/ui/tests/css-layers.test.mjs)
- [Popover stacking tests](../packages/ui/tests/popover-stacking.test.mjs)

**Current status — 2026-12-24:** Implemented and released in v7.1.2. The follow-ups listed in section 6 remain open.

## 1. Scope and decision

Use this specification to port the shared components from the sibling kit into
`packages/ui`. A shared component architecture makes it easier to port fixes
in either direction while the two packages keep independent releases. Within
each kit, the guards check that React output, stable CSS hooks and stylesheets
agree. Both kits can pass while their behaviour, modifiers or CSS values differ.

A host can target the hooks in its overrides. With the
component stylesheet loaded, the same hooks should also style plain markup that
supplies the documented structure, states and variables.

Adopt each contract, class helper and its tests together. Keep the existing
React and stylesheet entry points. Defer public class helpers, component CSS
subpaths and a combined component bundle. Exclude the Astro adapter, Effect UI
fixture and new framework support. Keep CMS-specific code in the admin package.

Byline already enables ripple by default in Button and ButtonGroup. Preserve
the existing implementation, opt-out and click handling. A separate feature
decision would be needed to replace it or expose a framework-neutral ripple.

### Comparison points

Both packages report 7.1.1. Use Git revisions to reproduce the comparison.

| Tree | Revision | Use |
| --- | --- | --- |
| Sibling `uikit/packages/uikit` | `bedd95b` (6.9.1) | Reference before the contract rollout |
| Sibling `uikit/packages/uikit` | `339f643` (7.1.1) | Target contracts, helpers, CSS, React and tests |
| Byline `packages/ui` | `55f66741` | Local behaviour and compatibility baseline |

For each row below, compare both current trees with the sibling reference.
It is a comparison point across repositories, not a claim of shared Git ancestry.
Apply the upstream changes to the local files. Check local history for subsequent
changes before starting a batch. Record the revisions and deliberate
differences under “Sync with @infonomic/uikit” in the
[UI README](../packages/ui/README.md) as described in phase 4.

## 2. Implementation rules

1. Port `src/components/@types/contract.ts` and `src/core/part-classes.ts`
   inside the UI package. Keep contracts data-only and use type-only imports.
   A contract identifies its stylesheet and records parts, module keys, public
   hooks, modifiers, states, composition and CSS variables where applicable.
2. Co-locate `<name>.contract.ts` and `<name>.classes.ts` with the stylesheet.
   The helper binds the contract to its CSS Module with
   `createPartClasses(contract, styles)`. Keep defaults and option mapping in
   the helper. Share option types with React without importing React at runtime.
   Preserve the upstream distinction between single functions and part maps.
3. React calls the helper, merges caller classes and passes through refs, props
   and events. React and Base UI still own interaction, focus, ARIA and state.
   Module keys and generated hashes are implementation details. Test stable
   hooks and module keys separately from build-specific hashes.
4. Translate `infonomic-*` hooks to `byline-*` in contract data, global CSS
   selectors, remaining JSX literals, tests and fixtures. Keep CSS Module keys
   intact unless a reviewed change requires a new key. Preserve global selector
   scope, specificity, ancestors, pseudo-classes, media queries and state
   combinations. Match each local rule with an equivalent plain selector in
   the same rule. Check dark themes and disabled states.
5. Keep Byline’s layer prelude and `byline-components.primitives` /
   `byline-components.cms` order. Keep local stacking tokens, overrides and
   utility precedence. Do not replace the package build or React barrel with
   its sibling’s. A component’s plain selectors ship with its stylesheet.
   Importing only the existing theme stylesheet need not load every component.

### Internal exports and Knip

Each `*.contract.ts` exports its contract for the corresponding helper to
import. Each `*.classes.ts` exports only functions, maps and types imported
by other TypeScript modules. For example, export `buttonClasses` for Button.
Keep options local unless another module imports the type. Expose a style
map only where a component actually consumes it. Omit upstream convenience
re-exports such as `buttonContract` from `button.classes.ts`.

The Node guards read contracts directly from their defining modules. Dynamic
imports in `.mjs` tests cannot justify extra exports to the
[public-export audit](../scripts/check-public-exports.mjs). Keep the helpers
and contracts out of the React barrel and package exports. Add no entries to
`knip.exports.baseline.json` for this port. Resolve new findings by removing
unused exports or using the symbol in the implementation.

### Phase 1 hook migrations

Remove the obsolete selectors without aliases. Search the workspace for
consumers, update any matches and include these substitutions in the release
note for hosts that supply their own markup or CSS.

| Old selector | Replacement | Scope |
| --- | --- | --- |
| `.infonomic-alert` and `.infonomic-alert-*` | `.byline-alert` and `.byline-alert-*` | Alert CSS, including parts, fade and intents. React already emits the Byline prefix. |
| `.byline-dropdown-error-text` | `.byline-checkbox-error-text` | Checkbox error message, paired with `.byline-error-text`. |
| `.byline-text-area--underlined` | `.byline-text-area-underlined` | TextArea base, focus and active selectors. |

Retain existing Byline hooks that still identify a distinct element or choice.
Upstream keeps some extra classes in JSX, including `infonomic-toast` and
`infonomic-control-button`. Prefix conversion in contracts alone misses these.
Keep the corresponding Byline hooks and test their placement. The brand icon
`infonomic-icon` is unrelated to the Alert correction.

## 3. Component inventory

Each row names the file stem relative to `packages/ui/src` within the stated
directory. Every row includes the contract, helper, React wiring, global CSS
coverage and tests. Hook names below omit the leading dot. Unless a rename is
listed above, the hook work is additive. The last column records local deltas
or a concrete regression check when no special merge is needed.

### Components under `components/`

| Stem | Upstream change and hook work | Byline merge or regression check |
| --- | --- | --- |
| `accordion/accordion` | Transition panel height using the measured height and starting/ending states. Cover `byline-accordion-root` through content. | Check that closing reaches zero without a final jump. Preserve trigger keyboard handling. |
| `avatar/avatar` | Bind root, image, fallback and text hooks. | Both trees removed the placeholder. Preserve optional src/alt, initials and no remote request without src (`7f705521`). |
| `badge/badge` | Generate `byline-badge` and modifier hooks from the helper. | Compare default and explicit choices with the recorded React output. |
| `button/button` | Emit size, intent, variant, full-width and shape hooks. Include IconButton’s square and round paths. | Preserve caller classes, disabled handling, refs and ripple opt-out. Check admin file, image and relation action styles. |
| `button/button-group` | Bind the group root and compose child Buttons. | Keep active/inactive choices, expansion and ripple context. |
| `button/combo-button` | Map wrapper, action, trigger, options, item, icon and label. | Test the primary action separately from opening and choosing an option. |
| `button/control-buttons` | Add size and icon hooks to stop, play and directional controls. Apply the directional icon colour. | Keep `byline-control-button` where currently emitted. Check icon contrast. |
| `button/copy-button` | Bind container and button. Retain explicit variant and intent hooks and omit absent values. | Verify copy feedback and that no class ends in `-undefined`. |
| `card/card` | Map card, header, title, description, content and footer. | Keep each caller class on its original element. |
| `chips/chip` | Cover icon, close, label and disabled state. Supply intent colours for `byline-chip-text`. | Preserve the behavioural variant hook and selection-driven filled/outlined appearance. Check the text selector and its variables in the source guards. |
| `container/container` | Bind `byline-container` and its options. | Check responsive layout with host utilities. |
| `dropdown/dropdown` | Cover trigger, group, label, items and nested menu parts. Style disabled items. | Verify disabled items cannot activate and keyboard navigation still works. |
| `hamburger/hamburger` | Cover button, box and inner span including active state. | Keep the separate `.component--hamburger` rules used by the host. |
| `notifications/alert` | Apply the prefix correction, emit fade and render `noeffect` without a status icon. | Preserve normal title weight, both title layouts, dismissal and the sign-in danger selector. |
| `notifications/toast` | Emit `byline-toast-root` and fully qualified viewport corner hooks in enter, exit and swipe rules. | Keep `byline-toast` on the root too. Check all corners and mobile placement. |
| `pager/pagination` | Add prefixed default, classic, dashboard, active and ellipses hooks. | Check first/last, previous/next and mobile toggle paths. |
| `scroll-area/scroll-area` | Cover viewport, scrollbar, thumb and corner states. | Verify horizontal and vertical scrolling, including DatePicker time selection. |
| `scroll-to-top/scroll-to-top` | Bind `byline-scroll-to-top` and its state styling. | Keep visibility and click behaviour. |
| `section/section` | Map `byline-section` and its options. | Preserve section layout and caller utilities. |
| `shimmer/shimmer` | Emit container and shimmer hooks. | Compare dimensions and animation with existing loading states. |
| `table/table` | Cover body, scroller, cells and footer. Apply the footer module class and `byline-table-footer`. | Keep semantic table elements and Tailwind precedence. Inspect footer with and without utilities. |
| `tabs/tabs` | Hide ending content as well as hidden content. Cover list, triggers and panels. | Keep `keepMounted` default true. Switch Image and Link in the Lexical inline image modal without losing edits or showing two panels. |
| `tooltip/tooltip` | Add arrow fill, outer stroke and inner stroke hooks. | Check focus and hover placement in both themes. |

### Fields under `components/inputs/`

| Stem | Upstream change and hook work | Byline merge or regression check |
| --- | --- | --- |
| `autocomplete` | Add popup size hooks, sized Label and transparent underlined fallback. | Keep `var(--z-index-popover)` on the local stacking rules. Check portalled selection. |
| `checkbox-group` | Bind `byline-checkbox-group`. | Keep the column layout and child label associations. |
| `checkbox` | Add indeterminate prop, indicator and state CSS. Size the sibling label and compose ErrorText with the corrected hook. | Preserve the local 0.25rem bottom margin, reverse layout and label overrides. Keep admin field persistence boolean. |
| `error-text` | Generate shared `byline-error-text` size hooks. | Check field-specific IDs and that shared styles supply error colour. |
| `help-text` | Generate shared `byline-help-text` size hooks. | Verify muted text and field IDs. |
| `input-adornment` | Bind adornment and modifier hooks. | Check both ends with underlined and outlined inputs. |
| `input-password` | Bind the toggle and focus-visible selector. | Keep the one-pixel focus ring and reveal control. |
| `input` | Compose shared Label and HelpText with input hooks. Fix underlined size/adornment selectors and colour fallbacks. | Keep both adornments, error handling and wrapper overrides. Check small labels and muted help text. |
| `label` | Add sm/md/lg and required hooks. Make shared Label own sizing. | Check label association and required marker. Review 14/16/16px sizes at the default root size. |
| `radio-group` | Add item container, item, indicator and label hooks alongside group direction. | Check keyboard selection and both directions. |
| `select` | Cover container, positioner, popup sizes, list, arrows, items and indicators. | Preserve local `var(--z-index-popover)` declarations. Check a Select opened inside a modal. |
| `text-area` | Compose Input and TextArea classes, including filled and outlined. Correct the underlined hook. | Keep `byline-text-area-<intent>` and check focus, active and error combinations. |

### Loaders and widgets under `src/`

| Stem | Upstream change and hook work | Byline merge or regression check |
| --- | --- | --- |
| `loaders/ellipses` | Bind `byline-loader-ellipsis` and dot hooks. | Keep the singular hook spelling and dot animation. |
| `loaders/ring` | Bind `byline-loader-ring` and arc hooks. | Check arc styling and animation. |
| `loaders/spinner` | Bind spinner, blade and inner blade. Port size and colour variable generation. | Check numeric pixels, CSS string sizes and omitted defaults. |
| `widgets/datepicker/datepicker` | Map input, positioner, popup, actions and time picker parts. | Keep popover stacking on the positioner. Preserve Calendar’s month/year `.select-content` at `calc(var(--z-index-popover) + 1)` and tests from `b0ff30ed`. |
| `widgets/drawer/drawer` | Port width, depth, backdrop and swipe state handling. | Extend the contract and helper with Byline’s `viewport` part, module key `viewport` and `byline-drawer-viewport`. Keep BaseDrawer.Viewport with display contents around Popup, top offset, swipe and scroll lock. |
| `widgets/modal/modal` | Give backdrop and wrapper matching plain starting/ending selectors. Wire header, container, content and actions. | Keep `var(--z-index-modal)` on both backdrop and wrapper, header heading discovery and `prose`. Verify focus restoration. |
| `widgets/timeline/timeline` | Emit outer, root, item, icon, heading, date and content hooks. | Check nested items and caller styling. |

### Adjacent files outside the 42 contracts

Keep Calendar’s React Day Picker integration and local CSS. IconButton consumes
Button styling. Neither needs a separate contract for this port. Keep Byline’s
`src/dnd/`, `src/widgets/image-lightbox/`, analytics, Byline, passkey and video
icons, `src/uikit.ts` and existing exports. Keep Search’s existing button
behaviour. Leave legacy global sheets, unrelated icon changes and asset
cleanup outside this work. Limit guard discovery to participating modules and
test the expected inventory explicitly so a deleted contract cannot silently
reduce coverage.

## 4. Delivery and acceptance

Ship phase 1 in its own normal Byline release. Phases 2–4 follow independently
of that release schedule. Record each deliberate difference against the
inventory with the component, reason and regression test.

### Phase 1. Release the behaviour and selector fixes

Port the Accordion, Tabs, disabled Dropdown, indeterminate Checkbox and
noeffect Alert fixes. Apply the three selector corrections. Add fallbacks for
`--label-color` (text), `--help-text-color` (muted) and
`--input-variant-underlined` (transparent). Supply Chip’s missing intent
colours. Leave the sizing changes for the relevant component batches.

**Acceptance**

- Record before/after observations in a running Storybook or Byline host.
  Close and reopen Accordion, switch mounted Tabs, try disabled menu items
  with mouse and keyboard, and exercise checked, unchecked and mixed Checkbox
  states. Confirm the mixed accessible state and that ordinary admin edits
  still write booleans. Render Alert with and without a title and status icon.
- Verify CSS with and without theme overrides. Check the corrected selectors
  in source and built CSS. The obsolete selectors are absent.
- Pass the existing layer and stacking tests and the checks in §5. Add a
  changeset covering the visible fixes, new Checkbox prop and all three
  selector migrations without aliases. Review the host CSS impact under
  Byline’s lockstep release policy. Ship without waiting for the factory,
  scene recorder or new guards.

**Phase 1 verification, 17 December 2026**

- In Chrome Storybook before the changes, the Accordion closed and the Roles
  tab replaced Details in the accessibility tree. After the changes, closing
  and reopening restored the panel and switching both ways exposed only the
  selected tab’s content. These observations establish the end states. The
  animation timing and intermediate frames still need visual confirmation.
- Clicking the disabled Dropdown item and pressing Enter while it had focus
  left the menu open. Both parent Checkbox variants cycled from mixed to
  checked, unchecked and back to mixed. Neutral Alerts rendered with and
  without a title alongside the other intents in both theme examples.
- The admin form regression test verified boolean values in submitted data
  and patches for both toggle directions. Built CSS checks confirmed the
  selector substitutions, five theme variable reads with fallbacks and all
  seven Chip intent mappings. Computed colours under custom host overrides
  still need browser verification.

### Phase 2. Establish the factory and guards

Before migrating any components, build the accepted phase 1 revision and
adapt the sibling’s React scene recorder in `tests/helpers/` to Byline’s dist
layout. Record hooks and module keys by element and option in
`tests/fixtures/class-output.json`. Record that revision alongside the fixture
and use it for scenes added later. This captures the selector corrections
already shipped in phase 1. Review intentional changes individually, including
removal of invalid class tokens. Never regenerate the whole baseline from
migrated output.

Start with Button and Checkbox. Include ErrorText in this batch because
Checkbox composes its root. Adapt these four sibling tests to Byline.

| Guard in `packages/ui/tests/` | Required failure |
| --- | --- |
| `part-classes.test.mjs` | A part loses its base class, picks the wrong modifier or emits a missing value as a class. |
| `anatomy-contract.test.mjs` | A part’s key, state or variable disagrees with its CSS. Optional theme reads lack fallbacks. |
| `plain-class-coverage.test.mjs` | A module rule lacks an equivalent public selector in the same state and context, or a stray public selector survives. |
| `class-output.test.mjs` | A recorded hook or module key disappears unexpectedly, or rendered generated classes lack built rules. |

Port the relevant CSS parser, module stub, render helpers and fixture data.
The sibling’s class-output test also names Modal, Badge and TextArea directly.
Enable those assertions with their batches. Exclude tests for unshipped Astro,
ripple and package subpaths. Incorporate the sibling’s `class-helpers.test.mjs`
checks for per-part output, helper cases and rendered scenes into the output
suite. These checks need representative option cases and scenes in addition to
the contracts. Reuse the upstream cases where they match Byline.

For `pnpm --filter @byline/ui test`, load the source `*.contract.ts` files
directly so a clean checkout needs no prior build. In `test:css-build`, load
the corresponding `dist/**/*.contract.js` files by relative path. Compare
the built contracts with the source data and check rendered output against
the built CSS. Fail if a compiled contract is missing. Adapt helper discovery
to pair files by stem instead of requiring helpers to re-export contracts.

**Acceptance**

- The reviewed fixture identifies the phase 1 revision and contains no
  generated hash as a compatibility promise.
- The three pilot modules pass all four guards. The pilot inventory is
  asserted explicitly. A missing file cannot produce a passing empty run.
- Demonstrate failures by temporarily removing a plain state selector,
  changing a modifier mapping, removing a variable fallback and dropping a
  recorded hook. Restore each change and rerun the tests.
- Verify source and built output, caller overrides and Button ripple behaviour.
  Check the pilot against real admin controls. Both Knip checks pass with
  no new baseline entries or package exports.

### Phase 3. Migrate the remaining modules

Work in dependency order. Complete shared text and field parts before Input,
Input before TextArea, and Select and ScrollArea before DatePicker. Group
button derivatives, display components, overlays and loaders into reviewable
batches. Add each batch to the expected inventory and exercise all changed
parts, including portal content that server rendering cannot show.

**Acceptance**

- All 42 stems have a contract and helper. The expected stems, discovered
  contracts and helpers agree exactly. The guards cover every contracted
  stylesheet, helper option and documented part. Test Drawer’s extra viewport.
- Review every inventory row. Record manual checks for the field sizes,
  table footer, directional icon, modal and drawer transitions, nested popovers,
  toast positions, admin overrides and Lexical panel switching. Verify keyboard
  operation, focus and light/dark themes where applicable.
- Run one host override check after Button and Modal have migrated. In the
  host stylesheet, add a temporary `@layer overrides` rule setting
  `border-radius: 17px` on `.byline-button, .byline-modal-container`. Open
  a Modal containing a Button without competing utility classes. Verify the
  computed radius on both elements, then remove the rule. Use the source
  coverage guard for plain selectors across all 42 modules.
- Confirm there are no unexpected class removals or changes to layer order,
  stacking, icons, drag-and-drop or image lightbox behaviour.

### Phase 4. Review the package and release

Keep the current package surface by default. If a consumer needs framework-neutral
exports, evaluate packaging, stylesheet distribution, behaviour adapters,
consumer tests and compatibility guarantees in a separate proposal.

**Acceptance**

- Compare package exports and built assets with the baseline. Existing React,
  CSS and layer imports resolve. No sibling package, Astro runtime or additional
  stylesheet import is required by a host.
- Run the verification commands below and the repository’s normal CI gates.
  Record manual browser results, including browser, theme and scenario.
- Add a changeset for the contract rollout, added hooks, sizing and appearance
  changes since phase 1. Review release impact under Byline’s lockstep policy.
- Add “Sync with @infonomic/uikit” under the existing relationship section
  in `packages/ui/README.md`. Record the sibling comparison and target
  revisions, Byline’s phase 1 fixture revision and each remaining local
  difference with its reason and regression check. Update it on every sync.

### Phase 2–4 verification record

The baseline comes from the unreleased Phase 1 commit `ef19ff98`. In a
disposable copy, the guards rejected a broken modifier, a missing variable
fallback, a missing selector, a changed hook and deletion of either a pilot
contract or its helper. The build retained every Phase 1 asset path, all
137 React exports and both layer exports. The three public CSS bundles
were byte-identical.

Firefox checks used local Storybook and a temporary Lexical host with a
stub image service. The host did not save content to a live admin database.

- In light and dark themes, small, medium and large Input and Checkbox
  labels measured 14, 16 and 16px. The directional arrow was white. Table
  footer OKLCH lightness measured 0.8672 in light and 0.18157 in dark.
- In the Avatar **Initials on Card** story, the fallback, Card and page
  had OKLCH lightness values of 0.8672, 1 and 1 in light and 0.3794,
  0.18157 and 0.1626 in dark. All six colours had chroma 0.0037 and
  hue 275.34°.
- A temporary host rule in `@layer overrides` gave both Button and Modal
  a computed 17px radius. The rule was removed. The default button showed
  a ripple and the opt-out suppressed it.
- Modal and Drawer returned focus on dismissal. Keyboard selection worked
  in a Select inside Modal and in the DatePicker month and year menus.
  Escape restored focus after changing December 2026 to November 2025.
  Toasts displayed in all four corners with both root hooks.
- Switching the Lexical image dialog from Image to Link and back left
  one visible panel and preserved the typed alt text. Escape closed the
  dialog and returned focus.

## 5. Verification commands

Run these from the Byline repository root after each implementation batch.
The build must precede the CSS build checks so the tests inspect fresh output.

```sh
pnpm --filter @byline/ui typecheck
pnpm --filter @byline/ui test
pnpm --filter @byline/ui build
pnpm --filter @byline/ui test:css-build
pnpm knip
pnpm knip:exports
git diff --check
```

Use `pnpm --filter @byline/ui storybook` for isolated states. Use the running
host for admin and Lexical interactions. The source and build guards cannot
verify animation timing, portal stacking or browser focus behaviour.

## 6. Follow-up tasks outside the rollout

Neither task blocks a release or adds a gate to the four phases.

1. **Upstream convergence.** Check Modal stacking, Calendar’s `.select-content`
   fix (`b0ff30ed`) and the Drawer viewport against the sibling kit. Port applicable
   fixes with regression tests. Review ripple behaviour in both kits before
   deciding whether to align the implementations. Record any remaining differences
   and their reasons in the UI README.
2. **Synchronisation tooling.** Build a read-only comparison script that reports
   both revisions and differences by component. Normalise the known CSS hook
   and layer prefixes. Identify Byline’s sublayers and Knip-driven export
   differences separately so other changes in those files remain visible.
   Classify drag-and-drop, the image lightbox and additional icons as Byline-owned.
   Verify that a changed modifier, CSS value or React handler appears in the
   report and that neither checkout changes.
