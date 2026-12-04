---
"@byline/core": minor
"@byline/db-postgres": minor
"@byline/db-mysql": minor
"@byline/client": patch
---

**`findOne` no longer counts every match before returning one document.** `findDocuments` accepts an optional `skipTotal` hint. A caller that sets it needs the page alone and must not rely on `total`. The PostgreSQL and MySQL adapters then skip their count query and report the page length as `total`. A custom `IDbAdapter` may ignore the hint and keep counting. The client's `findOne` sets it; `find` and every other caller still receive the full total. For the adapter query that `findOne` issues, an exact-match lookup returning one document from a 10,000-document collection, the median fell from about 15 ms to 10 ms on PostgreSQL and from about 22 ms to 12 ms on MySQL. These are local storage-harness measurements of the adapter call, not of SDK `findOne` latency.
