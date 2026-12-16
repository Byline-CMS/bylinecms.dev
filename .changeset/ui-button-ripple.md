---
'@byline/ui': patch
---

Button ripples respect reduced motion and preserve existing button positioning.
Disabled controls, secondary mouse buttons and both Search actions skip the
effect. Set `data-ripple="false"` on a button or its ancestor to opt out.
Ripple circles are removed when their animations finish or are cancelled.
