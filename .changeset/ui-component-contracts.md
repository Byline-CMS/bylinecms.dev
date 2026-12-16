---
'@byline/ui': minor
---

Add consistent `byline-*` styling hooks across 42 UI modules. React components
now use internal CSS contracts and class helpers. Existing imports stay the same.

Input, Autocomplete and Checkbox labels now follow field size. At the default
root size, small labels are 14px and medium and large labels are 16px.
Table footers receive their component styles, directional arrows are white
and disabled styles also apply to `data-disabled` controls.

Initials-only avatars now stand out on cards in both themes. Set
`--avatar-fallback-background` to override the default `--surface-item-active`.
