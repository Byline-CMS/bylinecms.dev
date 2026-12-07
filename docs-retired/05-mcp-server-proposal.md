---
title: "MCP Server — original proposal"
path: "mcp-original-proposal"
summary: "Historical MCP transport proposal, superseded by the October 2026 specification for delegated authoring and publication."
---

# MCP Server — original proposal

Companions:
- [Transports](../docs/05-reading-and-delivery/03-transports.md) — MCP is a **peer transport** in that family. It shares the operation layer with the HTTP bindings and differs only in how it surfaces operations (tools/resources/prompts vs HTTP routes). Read that first.
- [Client SDK](../docs/05-reading-and-delivery/01-client-sdk.md) — every MCP tool delegates to `CollectionHandle` / `document-lifecycle`. The hard problems (populate, status-aware reads, validation) are solved below the transport line.
- [Authentication & Authorization](../docs/07-auth-and-security/01-authn-authz.md) — actors and service authorization underpin the revised delegated-user design.
- [Relationships](../docs/04-collections/03-relationships.md) — `populate` and `hasMany` now supply the relationship support this earlier proposal awaited.
- [Markdown Export](../docs/05-reading-and-delivery/04-markdown-export.md) — the agent-readable representation **already shipped**: `documentToMarkdown`, `.md` routes, `llms.txt`. The MCP content tools should serve these same representations rather than invent a parallel shape.
- [Content Management in the Time of AI](../docs/02-why-byline/02-content-in-the-time-of-ai.md) — the "why": structured versioning, workflow, and provenance matter *more* when an LLM is the author. MCP is where that thesis meets a keyboard.

:::note[Superseded proposal]
The [MCP server specification](https://github.com/Byline-CMS/bylinecms.dev/blob/main/specs/2026-10-10-mcp-server-spec.md)
in `specs/2026-10-10-mcp-server-spec.md` supersedes this proposal as of
2026-10-10. It specifies delegated OAuth access, stateless Streamable HTTP,
top-level field-merge updates, create-only idempotency, and prompt-injection
defenses. It also removes the HTTP-first and outstanding `hasMany` prerequisites.
The sections below preserve the earlier rationale; their service-account-first
authentication and sequencing are historical, not current implementation guidance.
Social-channel orchestration remains the client's responsibility. Neither this
proposal nor the specification describes a shipped MCP server. The companion
[implementation plan](https://github.com/Byline-CMS/bylinecms.dev/blob/main/specs/2026-10-10-mcp-server-plan.md)
records the October implementation sequence. The [upcoming transport review](https://github.com/Byline-CMS/bylinecms.dev/blob/main/specs/2026-10-10-mcp-server-plan.md#strategy-review-before-benchmarking) will decide whether to move read and search ahead of authoring.
:::

## Overview

The [Model Context Protocol](https://modelcontextprotocol.io) lets an MCP host
(Claude Desktop, Claude in the browser, IDE agents, Cowork) discover and invoke
**tools**, read **resources**, and run **prompts** exposed by a server. An MCP
server for Byline turns a Byline installation into a first-class participant in an
agentic workflow: a model can query collections, draft documents, populate
relationships, and move content through the publishing lifecycle, under a scoped
actor, gated by the same abilities the admin UI obeys.

For an AI-first headless CMS, MCP provides an agent-native interface to Byline's
structured storage, immutable versioning, and workflow lifecycle. The same
authorization rules continue to apply when the caller is an autonomous agent.

## Why it fits Byline cleanly

The MCP server is a **thin binding**, not a new subsystem, because the work is
already done below the transport line:

- **The SDK is the substrate.** A tool handler resolves a `RequestContext`, calls
  one `CollectionHandle` / `document-lifecycle` method, and serializes: the same
  shape as a TanStack server fn or an HTTP route. Populate, status-aware reads,
  `beforeRead` row-scoping, and `afterRead` shaping all come for free.
- **Zod schemas are tool schemas.** Byline already derives a Zod schema per
  collection (the schema builder). MCP tool `inputSchema` is JSON Schema. So tool
  definitions are *derived from collection definitions* rather than hand-written.
  Most CMSes have no equivalent asset.
- **The workflow lifecycle is the safety model.** Immutable versioning +
  `defineWorkflow` give "AI drafts, humans publish" for free: the model creates a
  *draft version*; a human promotes it. No new safety machinery to invent.

## Scope discipline (the demo is mostly *not* Byline)

The motivating demo (*Claude researches a topic, gathers content, publishes to
several social channels, then publishes to a production Byline*) is Claude
orchestrating several MCP servers: a web/research MCP, social-channel MCPs, and
Byline's. Byline is **one node** in that graph.

```
            ┌──────────────── MCP host (Claude Desktop / Cowork) ───────────────┐
            │                                                                   │
   research MCP ──┐                                                  ┌── social-X MCP
                  ├──▶  model plans & orchestrates  ──────────────────┼── social-Y MCP
   web/fetch  ────┘                                                  └── Byline MCP ──▶ production Byline
                                                                                         (draft → review → publish)
```

This is a feature (it showcases MCP composability), but it must not inflate
Byline's build scope. Byline's job is **one tight, safe MCP over its own SDK**,
nothing more. The social and research nodes are other people's servers.

## Tool surface

Favor a **small set of generic, collection-parameterised tools** over a
combinatorial explosion of per-collection-per-verb tools. A handful of well-named
tools the model can reason about beats hundreds it must disambiguate:

| Tool                  | Maps to                                  | Notes                                        |
|-----------------------|------------------------------------------|----------------------------------------------|
| `list_collections`    | config / collection registry             | discovery: what can I work with?             |
| `describe_collection` | future allowlisted `CollectionDescriptor` | returns the authenticated transport field shape |
| `query_documents`     | `CollectionHandle.find` (where/sort/populate/depth) | status-aware; published-only by default |
| `get_document`        | `findById` / `findByPath`                | optional `populate` / `depth` / `locale`     |
| `create_document`     | `document-lifecycle` create              | **always creates a draft** (see Safety)      |
| `update_document`     | `document-lifecycle` update              | whole-document / field-level; patches stay admin-internal |
| `publish_document`    | `changeStatus` (workflow transition)     | gated; the human-promotion seam              |

`describe_collection` must not serialize `CollectionDefinition` or combine it
with `CollectionAdminConfig`. Both are live in-process contracts that may contain
functions and implementation instances, and the preferred co-located MCP server
does not register the React/admin presentation configuration at all. A future
`CollectionDescriptor` will be an explicit allowlisted projection of the server
collection registry and the authenticated actor's capabilities. Its exact fields
remain deferred until the HTTP or MCP consumer contract is implemented.

Two MCP affordances beyond tools are worth shipping:

- **Resources** — collections and individual documents exposed as browseable,
  attachable read-only context (`byline://collection/{path}`,
  `byline://document/{path}/{id}`). Lets a user *attach* content into a conversation
  rather than the model having to query for it.
- **Prompts** — pre-baked workflows ("draft a blog post for the `posts` collection
  from this research"), parameterised by collection. These encode the safe,
  intended authoring path so the model falls into the pit of success.

### How a tool is wired

```
   MCP host calls tool  create_document { collection: "posts", data: {...} }
                              │
                              ▼
   ┌──────────────────────── packages/mcp ───────────────────────────┐
   │  resolve service-account token  ─▶  RequestContext (scoped Actor)│
   │  inputSchema = Zod(posts)  ─▶  validate args  ─▶  structured errs │  ◀─ model self-corrects
   │  op.invoke(ctx, input)                                           │
   └──────────────────────────────┬───────────────────────────────────┘
                                   ▼
        document-lifecycle.create  ──▶  assertActorCanPerform('collections.posts.create')
                                   ──▶  beforeCreate hook · write DRAFT version
                                   ──▶  serialize  ──▶  tool result
```

The shared **operation layer** from [Transports](../docs/05-reading-and-delivery/03-transports.md) means
`create_document` and the HTTP `POST /api/posts` route invoke the *same*
`OperationDefinition`: MCP differs only in binding (tool envelope, JSON-RPC over
stdio / Streamable HTTP) rather than re-deciding what "create a post" means. Get
this right and MCP is another binding; get it wrong and MCP is a fourth
re-implementation of the contract.

## Safety model

Autonomous writes to a production CMS are genuinely risky; the design leans on
machinery Byline already has:

1. **Draft-by-default.** `create_document` / `update_document` always write a
   *draft* version. They cannot publish.
2. **Publish is a separate, gated transition.** `publish_document` is a workflow
   `changeStatus` call, ability-gated, and ideally surfaced as the human-promotion
   seam: the model proposes, a person disposes. The service account can be
   provisioned *without* the publish ability entirely, so a misbehaving agent
   physically cannot push live content.
3. **Validation feedback loop.** Bad input returns structured Zod errors (Byline's
   stable validation codes), which the model reads and self-corrects against,
   turning the schema into a guardrail rather than a wall.
4. **Provenance.** Versions are immutable and attributable to the service-account
   actor, so "what did the AI write, and when" is answerable after the fact: the
   [Content Management in the Time of AI](../docs/02-why-byline/02-content-in-the-time-of-ai.md) thesis in action.

## Authentication

MCP is non-interactive: there is no cookie, no login screen. It needs a
**service-account token** model: a token mints a scoped `Actor` whose abilities are
provisioned explicitly (e.g. `collections.posts.read`, `collections.posts.create`,
but *not* `collections.posts.publish`). This is new auth work (today's auth is
JWT-session, built for the admin UI) and it is shared with the HTTP API's
bearer-token need (see [Transports](../docs/05-reading-and-delivery/03-transports.md) → the auth seam). The
`SessionProvider` interface in `@byline/auth` is the extension point.

## Transport and deployment

MCP defines two transports; both are relevant:

```
  A) stdio  — host launches the MCP process locally
     Claude Desktop ──spawn──▶ byline-mcp (local) ──HTTP──▶ remote Byline /api
     requires the HTTP boundary (Transports) to exist first.

  B) Streamable HTTP — MCP server is a deployed, networked endpoint
     Claude (any host) ──HTTPS──▶ byline-mcp (co-located w/ Byline) ──in-proc──▶ @byline/client ──▶ Postgres
     the MCP server embeds the SDK and IS the remote boundary.
```

**Recommendation: (B), co-located Streamable HTTP**, embedding `@byline/client`
and talking straight to the adapter. It sidesteps needing a separate REST round-trip
for the "publish to production Byline" story and lets MCP be its *own* remote
boundary. Option (A) is viable too but couples MCP's ship date to the HTTP family's.
Either way the MCP server is `packages/mcp` and consumes the shared operation layer.

## Original sequencing proposal (superseded)

The thing that makes an MCP read experience impressive is **rich, populated
content**. An MCP that cannot represent many-to-many relationships will feel thin,
and the original proposal predated support for `hasMany`. It proposed three steps:

- Land `hasMany` and confirm `populate` is complete across relation cardinalities.
- Land the operation layer + `http-nitro` (proves the contract; see Transports).
- Then build `packages/mcp` as a binding over that proven surface.

Building MCP before the operation layer exists would mean inventing the contract
inside the MCP package and re-inventing it again for HTTP: the precise drift
Transports is structured to avoid.

## Code map

| Concern                          | Intended location                                      |
|----------------------------------|--------------------------------------------------------|
| MCP server entry / transport     | `packages/mcp/src/server.ts` (stdio + Streamable HTTP) |
| Tool definitions (generic verbs) | `packages/mcp/src/tools/`                              |
| Resource providers               | `packages/mcp/src/resources/`                          |
| Prompt templates                 | `packages/mcp/src/prompts/`                            |
| Zod → MCP inputSchema bridge     | `packages/mcp/src/schema/`                             |
| Shared operation layer           | `packages/http/src/operations/` (see Transports)    |
| Service-account actor + provider | extends `@byline/auth` `SessionProvider` (new work)    |
