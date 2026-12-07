---
title: "Search API"
path: "search-api"
summary: "Reference for collection and zone search, matching options, ranked hits, highlighted snippets, hydration, authorization, and current query limits."
---

# Search API

Companions:
- [Client SDK](../05-reading-and-delivery/01-client-sdk.md) — search uses the same configured `BylineClient` and request context as other reads.
- [The host i18n system](../08-internationalization/01-host-i18n.md) — hosts map URL and interface locales into content-locale preferences.
- [Portable multilingual analysis](./05-portable-analysis.md) — the analyzer interprets matching policy and converts query text into portable concepts.
- [Authentication and authorization](../07-auth-and-security/01-authn-authz.md) — collection abilities and `beforeRead` predicates finish provider results.
- [PostgreSQL and MySQL providers](./06-postgres-and-mysql.md) — both built-in providers implement the matching and highlighting behavior described here.

Byline exposes two search entry points: one for a single collection and one for a named zone containing several collections. Both return provider-ranked lightweight hits and can optionally attach documents through the normal read pipeline.

## Collection search

Use a collection handle when every hit has the same collection schema.

```ts
const result = await client.collection('docs').search({
  query: '"fractional indexing" arrays',
  fieldScope: ['title', 'summary'],
  matching: {
    operator: 'all',
    phrase: 'auto',
  },
  locale: 'en',
  limit: 20,
  offset: 0,
})
```

`CollectionHandle.search()`:

- asserts the collection's `read` ability;
- adds the collection path to the provider query;
- defaults locale to the client's default locale;
- defaults status to `published`;
- rejects queries above 1,024 UTF-16 code units;
- asks the provider to rank candidates; and
- applies row authorization and optional hydration before returning.

## Zone search

Use the client entry point when several collections should rank in one result set.

```ts
const result = await client.search({
  zone: 'site',
  query: 'forest restoration',
  locale: 'en',
  hydrate: true,
  limit: 20,
})
```

Zone membership comes from each collection's `search.zones`. A collection without explicit zones belongs to the implicit zone named after its own path.

An unknown zone throws `ERR_VALIDATION`. Collections the actor cannot read are excluded. The call throws the first collection ability error only when the actor cannot read any member of the zone.

Every zone hit includes `collectionPath`, so a caller can dispatch heterogeneous results to collection-specific presentation code.

## Query options

The collection and zone entry points share these options:

| Option | Type | Default | Meaning |
|---|---|---|---|
| `query` | `string` | required | Full-text query, limited to 1,024 UTF-16 code units |
| `fieldScope` | `string[]` | all configured body fields | Restrict matching to named fields from `search.body`; provider-capability gated |
| `matching` | `SearchMatching` | all concepts, automatic quoted phrases | Provider-neutral matching intent |
| `locale` | `string` | client default locale | Restrict search to one content locale |
| `status` | `'published' \| 'any'` | `'published'` | Provider row status filter |
| `where` | `QueryPredicate` | none | Accepted by the API; not applied by built-in SQL providers |
| `facets` | `string[]` | none | Requested facet fields; aggregation is not implemented by built-in SQL providers |
| `rangeFacets` | `SearchRangeFacetRequest[]` | none | Integer range aggregates; requires `capabilities.rangeFacets: true` |
| `limit` | `number` | `20` in built-in providers | Maximum provider candidates for the page |
| `offset` | `number` | `0` | Provider pagination offset |
| `hydrate` | `boolean` | `false` | Attach a document read through the normal pipeline |

`status: 'any'` relaxes the provider filter, but the standard lifecycle indexes only published views. It does not expose drafts unless a custom indexing path has written them.

### Request a histogram

For a provider that advertises `rangeFacets`, request integer buckets through either search entry point:

```ts
import type { SearchRangeFacetRequest } from '@byline/core'

// The collection declares an integer publicationYear in search.filters.
const rangeFacets: SearchRangeFacetRequest[] = [
  { field: 'publicationYear', start: 2000, end: 2027, gap: 1 },
]
const result = await client.collection('publications').search({
  query: 'forest',
  rangeFacets,
  limit: 0,
})
const years = result.rangeFacets?.publicationYear
```

The bounds are inclusive at `start` and exclusive at `end`. The provider returns ascending, contiguous `{ start, end, count }` buckets, including zero counts, and truncates the final bucket to `end`. Counts use the same query, filters, locale, status, and scope as the hits, independently of pagination.

The client requires finite bounds and gap, `gap > 0`, `end > start`, and no more than `MAX_RANGE_FACET_BUCKETS` (200) buckets per field. A field can appear only once and must be an integer declared in `search.filters`; a zone requires that field in every member collection. Invalid requests and non-empty requests to providers without the capability fail with `ERR_VALIDATION`. Omitted or empty requests remain valid. The [provider contract](./04-provider-contract.md#integer-range-facets) describes the full validation and response requirements.

The `structuredFilters` capability separately advertises whether the provider applies `where`. The client forwards `where` unchanged even without this flag for compatibility. If your feature requires filtered search, check `provider.capabilities.structuredFilters === true` before using it. A provider that advertises support must reject unsupported fields or operators instead of ignoring them.

## Result locale and query language

`locale` is the **result content locale**: it selects one exact locale slice from the index. It is not the host interface language, and it does not promise that Byline understands or translates the language in which the visitor typed the query.

:::warning[`locale` must resolve to a content locale]
The index stores one row per publicly deliverable [content locale](../08-internationalization/03-content-locales.md) — the source, plus each translation that is complete in the published version and, in a collection that advertises locales, checked — and search applies no read-style locale fallback. When a frontend's interface languages differ from its content locales, the host must map URL or interface context to a content-locale preference before calling `search()`. A common policy passes configured content locales through and maps an interface-only locale to the installation's current default content locale. Passing the interface locale verbatim can filter on rows that never exist and return zero hits. The client default used when `locale` is omitted must likewise be a content locale.
:::

The current provider contract couples two jobs to this one value:

1. providers filter indexed rows by content locale; and
2. the built-in SQL providers pass the same value to portable query analysis, while native providers commonly use it to select a language-specific query field.

The language or scripts present in the query are a separate concern. A visitor can type Thai text while asking for English documents, and one query can contain several scripts. Byline does not currently expose an independent query-language hint. Literal mixed-script recall is provider-dependent and is not yet covered by the conformance contract. Searching for a translated concept in another language requires a separate, explicitly advertised translation or semantic capability.

### Locale-scoped search user interfaces

When interface and content locales differ, make the result scope visible. A selector labelled **Content language**, **Results in**, or **Search documents in** should list configured content locales rather than interface locales. Default it to the URL locale when that is a content locale and otherwise to the installation's default content locale. Changing it should not change the surrounding interface language.

A zero result establishes only that the selected content-locale slice contains no lexical match under the current provider and matching policy. Prefer wording such as **No matching documents were found in Thai** over an unqualified **No results**. A host may offer explicit searches in other content locales, but should present independently ranked locale groups rather than blend scores from different analyzers into one unexplained ordering.

## Matching policy

```ts
interface SearchMatching {
  operator?: 'all' | 'any'
  minimumShouldMatch?: number
  phrase?: 'auto' | 'required' | 'off'
}
```

| Setting | Behavior |
|---|---|
| `operator: 'all'` | Every analyzed concept must match |
| `operator: 'any'` | Any analyzed concept may match |
| `minimumShouldMatch: n` | At least `n` concepts must match; valid only with `operator: 'any'` |
| `phrase: 'auto'` | Quoted spans become ordered phrase constraints |
| `phrase: 'required'` | The complete non-empty query must also match as an ordered phrase |
| `phrase: 'off'` | Disable all phrase constraints, including quoted spans |

Both built-in providers implement all of these settings. They translate the same portable concept plan into different database query syntax.

## Field-scoped matching

`fieldScope` contains collection field paths, not physical database or search-engine field names. Each name refers to the `SearchField.name` that core projects from the collection's `search.body` declaration. Providers map those logical names onto their own index representation.

```ts
await client.collection('publications').search({
  query: 'forest restoration',
  fieldScope: ['title', 'authors'],
})
```

An omitted scope searches the complete configured body. A provider must set `capabilities.fullText.fieldScope: true` before accepting a scope. Providers that cannot retain or query named body fields must reject the option rather than silently search every field. Zone searches may use a scope only when the participating collections give the selected names compatible meaning; Byline does not reinterpret or alias field names across schemas.

## Results

```ts
interface ClientSearchResults {
  hits: Array<{
    collectionPath: string
    documentId: string
    locale: string
    title: string
    path: string | null
    score: number
    highlights?: Record<string, string[]>
    document?: ClientDocument
  }>
  total: number
  facets?: Record<string, Array<{ value: string; count: number }>>
  rangeFacets?: Record<string, Array<{ start: number; end: number; count: number }>>
}
```

`title` is the collection identity value copied into the index for display. It may not be a literal field named `title`. `score` is provider-assigned and only comparable within one result set.

The built-in providers currently return highlighted body fragments under `highlights.body`. They do not return facet buckets.

## Render highlights safely

Portable snippets preserve original source text and insert `<mark>` delimiters around matching ranges. The string is not trusted HTML. Split the delimiters and let your rendering framework escape all text.

```tsx
function Highlighted({ snippet }: { snippet: string }) {
  const parts = snippet.split(/(<mark>.*?<\/mark>)/g)

  return (
    <>
      {parts.map((part, index) => {
        const match = /^<mark>(.*?)<\/mark>$/.exec(part)
        return match == null ? (
          <span key={index}>{part}</span>
        ) : (
          <mark key={index}>{match[1]}</mark>
        )
      })}
    </>
  )
}
```

Do not pass the complete snippet to `dangerouslySetInnerHTML`. The provider marks exact, normalized, expanded, identifier, and Han-gram matches from the stored original body.

## Hydrate results

Set `hydrate: true` when a result needs fields beyond the lightweight hit:

```ts
const result = await client.collection('news').search({
  query: 'launch',
  hydrate: true,
})

const summary = result.hits[0]?.document?.fields.summary
```

Byline batch-reads each collection's candidate ids through its ordinary read path. If the runtime has registered an admin `itemView`, its columns define the projection; otherwise hydration reads the full field set.

Hydration reads each hit's own locale slice exactly (`onMissingLocale: 'omit'`) with the search's locale visibility, so a hit is never hydrated with substituted source-locale content. Hydration:

- applies `beforeRead`;
- runs `afterRead`;
- preserves provider ranking order;
- removes stale hits whose document no longer resolves; and
- attaches the surviving `ClientDocument` as `hit.document`.

## Authorization after ranking

The provider owns retrieval and ranking. Core owns authority.

When a collection has a `beforeRead` predicate, Byline re-resolves the provider candidate ids through the normal strict read pipeline. Unauthorized ids are removed before results leave the client.

Every **public** search (the default, `status: 'published'`) also re-checks each hit's locale against the current read policy, even without a `beforeRead` hook and even with `_bypassBeforeRead`. An index slice can be stale for a moment — for example, between an editor unchecking a translation and the reindex that follows — and a hit whose locale is no longer publicly deliverable is removed. One batched read per collection per page performs the check. When the check removes a hit that no `beforeRead` predicate accounts for, the client logs a warning with the collection path, document id, and locale so that you can reindex the document.

The locale check does not change the provider's `total` or facets. Public locale eligibility is the same for every reader, and indexing applies the same rule, so the provider's aggregate already counts only publicly eligible slices. A stale entry can make `total` briefly count a hit that the page no longer shows, until reindexing removes it.

A restriction that depends on the reader is different. When a collection has an active `beforeRead` predicate, or a zone search excludes member collections the actor can't read, the provider's aggregate can count rows this reader is not allowed to see. Those searches follow the restricted-result convention:

- `total` becomes the number of hits surviving the current provider page, so it is at most the page size;
- provider `facets` and `rangeFacets` are omitted to avoid leaking aggregate counts;
- a page can contain fewer hits than `limit`; and
- callers should advance using the requested provider `offset`, not the number of hits received.

Every other search, public or editorial, passes the provider `total`, `facets`, and `rangeFacets` through unchanged. Byline 6.7.0 applied the restricted-result convention to every public search; 6.7.1 reversed that change, and every later release passes the aggregates through.

Exact corpus-wide authorized totals require pushing a supported predicate into the provider. The current built-in SQL providers do not implement that query path.

## Current limits

Byline already supports full-text search with both SQL providers. The [retrieval roadmap](https://github.com/Byline-CMS/bylinecms.dev/blob/main/specs/2026-10-31-extraction-retrieval-track-roadmap.md) tracks the proposed rules and shared provider tests for filters, facet counts under access restrictions, locale discovery and index visibility. You can use the capabilities below to determine what your provider supports today.

The public types carry `where`, `facets`, `rangeFacets`, and their result buckets for providers that implement those features. The PostgreSQL and MySQL providers leave `rangeFacets` and `structuredFilters` unset (false) and currently report:

```ts
{
  facets: false,
  typoTolerance: false,
  semantic: false,
  bm25: false,
  weighting: true,
  highlights: true,
  fullText: {
    nativeAnalysis: false,
    portableAnalysis: true,
    allTerms: true,
    anyTerms: true,
    minimumShouldMatch: true,
    phrase: true,
    fieldScope: false,
  },
}
```

Do not expose facet controls, field-scoped matching, typo correction, semantic search, or a BM25 guarantee unless the registered provider advertises that capability. There is no provider-specific query extension bag in the shipped contract.
