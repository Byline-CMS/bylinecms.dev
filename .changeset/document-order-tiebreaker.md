---
"@byline/db-postgres": patch
"@byline/db-mysql": patch
---

**List views ordered by `created_at`, `updated_at` or `order_key` now break ties by document id.** Documents that share a timestamp previously came back in whatever order the query plan produced. That order could differ between plans, or between pages of one listing, so a row could repeat or be skipped at a page boundary. `findDocuments` now appends `document_id` in the requested direction, or after the existing `created_at DESC` tiebreak for `order_key`. Rows with distinct timestamps keep their current order. Field sorts already broke ties this way.
