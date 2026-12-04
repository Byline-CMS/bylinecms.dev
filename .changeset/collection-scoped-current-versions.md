---
"@byline/db-postgres": patch
"@byline/db-mysql": patch
---

**List views and status counts number only the listed collection's versions.** `findDocuments` and `getDocumentCountsByStatus` previously read the current-version views. Those views number every version in the installation, in every collection, before applying a collection filter. Both reads now use an equivalent collection-scoped derived table, so their cost follows the listed collection rather than the whole installation. Results, totals and status counts are unchanged, and the views themselves are unchanged.

Measured locally with the storage benchmark harness, with 10,200 versions across two collections:

- **Listing a 200-document collection:** wall time fell from about 8 ms to 3 ms on PostgreSQL and from about 21 ms to 3 ms on MySQL.
- **Listing a collection that holds almost every version:** on PostgreSQL this is unchanged for a plain page and faster for filter plus sort (about 53 ms to 46 ms). On MySQL it is about 25% slower for a plain page (about 25 ms to 31 ms), because MySQL's optimizer reads such a collection through its index rather than scanning the table.
