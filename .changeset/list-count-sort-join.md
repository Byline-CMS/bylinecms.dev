---
"@byline/db-postgres": patch
"@byline/db-mysql": patch
---

**Sorted list views count their matches without evaluating the sort.** The `findDocuments` count query no longer includes the field-sort lateral join, which can never change the count. Results and totals are unchanged. On a 10,000-document collection sorted by a field, the count statement takes about 6 ms instead of 13 ms on PostgreSQL and about 12 ms instead of 29 ms on MySQL, measured locally with the storage benchmark harness.
