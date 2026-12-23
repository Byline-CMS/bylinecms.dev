# @byline/host-tanstack-start

TanStack Start host adapter for Byline CMS — the framework-coupled glue
between Byline's framework-neutral packages and a TanStack Start
application. Server functions, request-scoped auth context, integration
glue for the field/admin service contracts, the admin shell (chrome +
per-area page containers), and route factories that turn each host
route file into a ~10-line re-export.

## Scope

This package is **not** a thin glue layer. It contains the admin shell,
the admin pages, and the server transport for TanStack Start hosts. The
document form runtime, the field widgets, and the account, permissions,
and sign-in components come from `@byline/admin`. The directories under
`src/` are:

- `admin-shell/chrome/*` — app bar, menu drawer, breadcrumbs, dashboard,
  sign-in page, route-error boundaries, layout primitives
- `admin-shell/{collections,singletons,scheduled-publications,admin-users,admin-roles,admin-activity}/*`
  — per-area page containers built on `@byline/ui` primitives and
  `@byline/admin/react`
- `routes/*` — TanStack Router file-route factories that compose the
  shell + page containers. The account and permissions routes render
  components imported from `@byline/admin`
- `server-fns/*` — TanStack Start server functions for collections,
  singletons, preview, the admin modules from `@byline/admin`, auth,
  admin interface locale, analytics, and the AI assistant
- `integrations/*` — the `HostRequestBridge` registration that
  `@byline/client/server` reads requests and cookies through, session
  middleware and renewal, upload and analytics-agent serving, and the
  `bylineFieldServices` / `bylineAdminServices` bindings that adapt
  TanStack Start primitives onto the framework-neutral service contracts
  in `@byline/admin`
- `i18n/*` — admin interface locale resolution for a request, the locale
  cookie, and `resolveServerTranslator()`
- `vite/*` — build-time helpers exported from
  `@byline/host-tanstack-start/vite`: `bylineClientHookBoundary()`,
  `bylineAnalyticsDev()`, and `bylineNitroFeatures()`

There is no `auth/` directory. Request-scoped session handling lives in
`integrations/`, and the auth server functions live in `server-fns/auth/`.

Porting Byline to a different framework (Next.js, Remix, etc.) means
reimplementing the equivalents of `admin-shell/`, `routes/`,
`server-fns/`, and `integrations/` against that framework's router and
server-action primitives. The framework-neutral packages (`@byline/core`,
`@byline/admin`, `@byline/client`, `@byline/auth`, `@byline/ui`) stay
identical across hosts.

## About Byline

This package is part of [Byline CMS](https://github.com/Byline-CMS/bylinecms.dev)
— a developer-friendly, open-source headless CMS with versioning, editorial
workflow, and content translation as first-class concerns.

For documentation, the full architecture overview, and getting started
instructions, see the main repository:
<https://github.com/Byline-CMS/bylinecms.dev>.

## License

MPL-2.0
