---
'@byline/ui': minor
---

Add an `indeterminate` prop to Checkbox for mixed selections. Fix Accordion closing,
hide outgoing Tabs panels, dim disabled Dropdown items and render neutral Alerts
without a status icon. Supply missing field colour fallbacks and Chip text colours.

Hosts with custom CSS or markup should replace `.infonomic-alert` and
`.infonomic-alert-*` with `.byline-alert` and `.byline-alert-*`,
`.byline-dropdown-error-text` with `.byline-checkbox-error-text`, and
`.byline-text-area--underlined` with `.byline-text-area-underlined`.
The old selectors have no aliases.
