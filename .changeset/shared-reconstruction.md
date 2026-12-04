---
"@byline/core": minor
"@byline/db-postgres": patch
"@byline/db-mysql": patch
---

**The SQL adapters share one copy of document reconstruction.** `@byline/core` now exports `reconstructStoredFields`, `unionRowsToFlattenedStores` and the `StoredMetaRow` type. These are the dialect-free steps that turn a version's typed-store rows and meta rows into a document's `fields`. The PostgreSQL and MySQL adapters previously each carried an identical private copy, and both now call the shared functions. Read results are unchanged.
