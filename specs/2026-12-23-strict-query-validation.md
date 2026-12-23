# Strict query validation

Status: implemented as an opt-in setting in the 7.x line. Strict becomes the default in 8.0.

This document records the contract for validating the `where` and `sort` arguments of a client read. It follows from phase 7 of [the package review](./2026-12-23-package-review.md), which left the question of whether unsupported input should throw.

## Problem

A client read accepts input it cannot honour and says nothing:

- A `where` key that names no field is skipped, so `where: { departmantId: 'finance' }` returns the whole collection.
- A `sort` key that names no field, or a second sort key, is ignored and the read orders by creation time.
- Several other clauses are dropped: `query` inside a combinator or a relation sub-clause, a relation sub-clause whose target cannot be resolved, a filter on a structure field, and an empty `$or`.

Each of these looks like a working query during development.

## Setting

`queryValidation` takes `'permissive'` or `'strict'`. It can be set on the server configuration, where every client created from that configuration uses it, and on `createBylineClient`, where it overrides the configuration.

```ts
createBylineClient({ config, requestContext, queryValidation: 'strict' })
```

The default is `'permissive'` in 7.x, which is the behaviour before this change. There is no per-call option; a query is either valid for the collection or it is not, and a per-call escape would defeat the purpose of turning the setting on.

## Rules in strict mode

A violation throws `ERR_VALIDATION`. The message has the form `invalid where clause for '<collection>': <reason>` or `invalid sort for '<collection>': <reason>`, and `details` carries `collectionPath` and `reason`.

| Input | Strict behaviour |
|---|---|
| `where` key that is not a field, a reserved document key or a combinator | Throws. |
| Filter on a field with no value store (a group, array or blocks field) | Throws. |
| `query` that is not a string | Throws. |
| `query` inside `$and`, `$or` or a relation sub-clause | Throws. |
| Relation sub-clause on a field with no target collection, or whose target is not registered | Throws. |
| Relation sub-clause parsed without a parse context | Throws. |
| `$or` with no children, or with a child that contains no clause | Throws. |
| Unknown operator, empty operator object, non-array combinator | Throws. This is unchanged: it already throws in permissive mode. |
| `sort` with more than one key | Throws. |
| `sort` key that is not a top-level field with a value store or a sortable document column | Throws. `path` is not sortable. |
| `sort` direction other than `asc` or `desc` | Throws. |
| No `where`, no `sort`, or an empty object | Valid. |
| Valid query with no matches | Returns an empty result. |

The same rules apply inside a relation sub-clause, against the target collection.

## What does not change

- `beforeRead` security predicates keep their own, stricter rule set and are always validated, whatever the setting. They reject `query`, empty predicates and non-UUID `id` values, which caller queries may use. The two rule sets share the operator checks and the field lookups in `packages/core/src/query/parse-where.ts`; they are not merged.
- Permissive mode behaves as before.
- The `where` argument of a search is passed to the search provider and is not covered. Structured search filtering should adopt these rules when it is designed.

## Admin list

The admin list read takes its sort from a URL parameter. A hand-edited or outdated link must not turn into an error page when a host turns strict validation on, so the host ignores a URL sort that the collection cannot sort by and falls through to the stored preference and the configured default. It does this in both modes.

## Transition

| Release | Behaviour |
|---|---|
| 7.2 | `queryValidation: 'strict'` is available. Default `'permissive'`. |
| Later 7.x | The reference application and downstream hosts turn it on. |
| 8.0 | Default `'strict'`. `'permissive'` remains available for one major version. |

## Tests

Parser tests cover each row of the table in both modes. Client tests cover the setting's precedence and that `find`, `findOne` and `findForEdit` apply it.
