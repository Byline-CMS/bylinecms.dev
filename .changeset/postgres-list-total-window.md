---
"@byline/db-postgres": patch
---

**PostgreSQL list views return the page and its total from one statement.** `findDocuments` now reads the total as `count(*) OVER ()` on the page query instead of running a separate count statement. It counts separately only for an empty page beyond page 1, which has no row to carry the total. Results and totals are unchanged.

In a same-session comparison on a 10,000-document collection (50 samples each, measured locally with the storage benchmark harness), median call times changed as follows:

- plain page: 17.2 → 13.9 ms;
- filter plus sort: 46.0 → 27.0 ms;
- sort only: 25.3 → 21.9 ms;
- page 50: 17.8 → 14.1 ms.

The MySQL adapter keeps its separate count. There, the window aggregate made MySQL evaluate the page's path subquery and document join for every match before `LIMIT`, which slowed plain pages.
