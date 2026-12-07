# Retired documentation

This directory holds Byline guides that describe earlier releases, and design proposals that a later specification replaced. The guides are kept for installations that still need to move through those releases. They are no longer maintained, the documentation importer no longer picks them up, and `pnpm docs:check` does not validate them. Pages that were imported into a CMS before the move keep their existing publication status until someone changes it there.

Current documentation lives in [`docs/`](../docs/01-getting-started/index.md). To upgrade a current installation, read the [release notes](https://github.com/Byline-CMS/bylinecms.dev/releases) for the releases you are moving through, and use the `byline storage` commands described in the CLI guide's [Fresh baselines, rebuilds, and upgrades](../docs/01-getting-started/01-cli.md#fresh-baselines-rebuilds-and-upgrades) section to upgrade the core database schema.

## Upgrade guides up to v6

Follow these in order from the release you are on.

| Guide | Covers |
|---|---|
| [Upgrading from 3.21 to 4.x](./04-upgrading-to-v4.md) | Package alignment, route configuration, server-only hooks, and the `@byline/client/server` and `@byline/generated-types` import surface. |
| [Upgrading from 4.11 to 4.12](./05-upgrading-to-v4-12.md) | Renamed configuration and locale properties, host-owned site URLs, and removed compatibility APIs. |
| [Upgrading from 4.19 to 5.x](./06-upgrading-to-v5.md) | Required document revisions on every existing-document mutation, editable reads, and the rollout and rollback boundary. |
| [PostgreSQL v5 cutover](./07-postgresql-v5-cutover.md) | The fenced database cutover for a PostgreSQL installation moving to v5. |
| [MySQL v5 cutover](./08-mysql-v5-cutover.md) | The fenced database cutover for a MySQL installation moving to v5. |
| [Upgrading from 5.2 to 6.x](./09-upgrading-to-v6.md) | The PostgreSQL search-schema repair and rebuild, and rich text fields that accept only the structures their editor registers. |

## Superseded proposals

| Document | Status |
|---|---|
| [MCP Server — original proposal](./05-mcp-server-proposal.md) | The service-account-first, HTTP-first MCP design, superseded on 2026-10-10 by the [MCP server specification](../specs/2026-10-10-mcp-server-spec.md). The current design is described in [MCP Server](../docs/05-reading-and-delivery/05-mcp-server.md). |

Each guide was accurate for the release it names. Links from these guides into `docs/` point at the current documentation, which may have changed since the guide was written. To read the documentation as it stood at a release, browse the repository at that release's tag, for example [`v6.16.0`](https://github.com/Byline-CMS/bylinecms.dev/tree/v6.16.0/docs).
