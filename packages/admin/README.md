# @byline/admin

The admin subsystem of Byline CMS. The package has two halves that share one
set of modules:

- **A server half** — admin users, roles, permissions, account self-service,
  preferences, and the built-in session, password, and passkey machinery. It is
  framework-neutral: a host adapter wires the commands through a
  `RequestContext`.
- **A React half** — the document editor (form runtime, field widgets, layout
  primitives, and editor widgets) and the management screens for each admin
  module. The components do not depend on a router or a server-function
  transport. A host supplies those through service contexts.

`@byline/host-tanstack-start` is the host adapter that binds both halves to
TanStack Start. Generic React primitives with no CMS concepts live in
`@byline/ui`.

This package is part of [Byline CMS](https://github.com/Byline-CMS/bylinecms.dev)
— a developer-friendly, open-source headless CMS with versioning, editorial
workflow, and content translation as first-class concerns.

## Server modules

Each module lives under `src/modules/<name>/` and is importable from its own
subpath. Prefer the per-module subpaths over the root barrel.

| Specifier | Contents |
| --- | --- |
| `@byline/admin` | Root barrel: `registerAdminAbilities`, `createCommand`, `assertAdminActor` / `requireAdminActor`, the `AdminStore` type, and a re-export of the server modules below except `admin-preferences`. |
| `@byline/admin/admin-users` | Admin user commands, service, repository contract, DTOs, schemas, errors, abilities, and the super-admin seed. |
| `@byline/admin/admin-roles` | Role commands, service, repository contract, DTOs, schemas, errors, and abilities. |
| `@byline/admin/admin-permissions` | Role ability grants and the registered-ability inspector data. |
| `@byline/admin/admin-account` | Self-service commands for the signed-in administrator: read and update the account, change the password, and set the preferred admin interface locale. |
| `@byline/admin/admin-preferences` | Per-user admin preference commands, service, and repository contract. |
| `@byline/admin/admin-activity` | The abilities that guard the admin activity log. |
| `@byline/admin/analytics` | Analytics abilities and types for the admin analytics dashboard. |
| `@byline/admin/auth` | `JwtSessionProvider`, password hashing and verification, `resolveActor`, the password sign-in and passkey rate limiters, passkey storage validation, auth maintenance tasks, and the repository contracts for refresh tokens, login sessions, and passkeys. |

The `admin-users`, `admin-roles`, and `admin-permissions` modules each ship
`commands`, `service`, `repository`, `schemas`, `dto`, `errors`, and
`abilities`. `admin-preferences` ships the first four, and `admin-account` ships
`commands`, `service`, `schemas`, and `errors` over the admin-users repository.
A command built with
`createCommand` validates its input, asserts the actor's ability, and then calls
the service. The repositories are contracts only. A database adapter implements
them and bundles them as an `AdminStore`, for example `createAdminStore()` from
`@byline/db-postgres/admin` or `@byline/db-mysql/admin`.

The repository contracts, their row types, the admin user and role errors, and
the passkey storage checks are defined in `@byline/auth/admin-store` and
re-exported from the entry points above. A database adapter imports them from
`@byline/auth/admin-store`, so it does not depend on this package.

Third-party session providers are kept out of this package. They implement the
`SessionProvider` contract from `@byline/auth` directly.

## React surface

| Specifier | Contents |
| --- | --- |
| `@byline/admin/react` | The document editor: `FormRenderer` and the form context, `FieldRenderer` and every per-type field widget, the `AdminGroup` / `AdminRow` / `AdminTabs` layout primitives, `StatusBadge`, `DiffModal`, the source-locale badge, document actions, the path widget, editor view state, `BylineFieldServicesProvider`, and the validation-error translation helper. |
| `@byline/admin/services` | `BylineAdminServicesProvider` and `useBylineAdminServices`, the context through which a host supplies the admin module operations to the management screens. |
| `@byline/admin/admin-users/components/*` | `create`, `update`, `roles`, and `set-password` screens. |
| `@byline/admin/admin-roles/components/*` | `create`, `update`, and `permissions` screens. |
| `@byline/admin/admin-permissions/components/inspector` | The abilities inspector. |
| `@byline/admin/admin-account/components/*` | `container`, `update`, `change-password`, and `theme`. |
| `@byline/admin/auth/components/*` | `sign-in-form` and `passkey-manager`. |
| `@byline/admin/analytics/components/dashboard` | The analytics dashboard. |

`@byline/admin/react` is a single barrel on purpose. A bundler that pre-bundles
subpaths separately would give each subpath a private copy of the form and
field-services contexts.

The compiled components import CSS module files. A host must run this package
through its bundler's CSS pipeline instead of loading it as a Node external.
The reference application's `vite.config.ts` shows the Vite and Nitro settings.

## Source layout

| Directory | Contents |
| --- | --- |
| `src/modules/` | The server modules and their `components/` screens. |
| `src/forms/` | The form runtime: renderer, context, submission, document actions, scheduled publication control, and editor view state. |
| `src/fields/` | Field widgets, `FieldRenderer`, and the field-services context. |
| `src/presentation/` | The group, row, and tabs layout primitives. |
| `src/widgets/` | The diff viewer, status badge, and source-locale badge. |
| `src/services/` | The admin-services context and its contract types. |
| `src/lib/` | `createCommand`, the admin actor assertions, and the validation-error translator. |
| `src/vendor/` | A vendored Argon2 implementation used for password hashing. |

## Documentation

- [Authentication and authorization](https://github.com/Byline-CMS/bylinecms.dev/blob/develop/docs/07-auth-and-security/01-authn-authz.md)
  covers actors, abilities, sessions, and the admin modules.
- [Passkeys](https://github.com/Byline-CMS/bylinecms.dev/blob/develop/docs/07-auth-and-security/03-passkeys.md)
  covers passkey sign-in and its storage.
- [Admin UI](https://github.com/Byline-CMS/bylinecms.dev/blob/develop/docs/09-admin-ui/index.md)
  covers the editor, admin configuration, and the UI kit.

## License

MPL-2.0
