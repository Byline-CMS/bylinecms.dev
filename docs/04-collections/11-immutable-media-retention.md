---
title: "Immutable media retention"
path: "immutable-media-retention"
summary: "What Byline retains in file storage when document versions are superseded, documents are duplicated, or documents are soft-deleted, and why no storage is reclaimed."
---

# Immutable media retention

Companions:
- [File / Media Uploads](./06-file-media-uploads.md) — the upload pipeline that writes the source files and variants, and the `variants` metadata persisted with them.
- [Stored-file content identity](./10-stored-file-content-identity.md) — the `fileHash` and `storageValidator` recorded for a stored source, which identify its bytes while it is retained.
- [Document Storage](../03-architecture/01-document-storage.md) — immutable document versions and the `store_file` rows that hold stored paths.
- [Transactions](../03-architecture/03-transactions.md) — the compensation path for the storage boundary that database transactions cannot cover.

## Overview

This document describes what happens to stored source files and generated image variants when a document version is superseded, a document is duplicated, or a document is soft-deleted: Byline retains them, and it has no supported operation that reclaims their storage. Read it before you write cleanup logic in a hook or change `UploadConfig.sizes` on a collection that already holds media. [File / Media Uploads](./06-file-media-uploads.md) describes the upload pipeline that writes these files and the file envelope (`StoredFileValue`) that records their paths.

## Retention across versions and soft delete

Byline treats each stored source path and each persisted variant path as part of an immutable
document version. Replacing media writes a new file envelope for the new version; it does not
rewrite the envelope held by an older version. Duplicating a document can also carry the same
stored paths into another logical document. A source or variant path can therefore have several
retained database references.

:::warning[Soft delete does not reclaim storage]
Soft delete tombstones every version and releases the document's live path, but it deletes no
source files or generated variants. The document's field rows and stored path values remain
available for trusted history and a future whole-document restoration workflow.

Byline has no supported purge or reference-safe storage reclamation operation. Do not infer that
an object is unreferenced from one deleted document or one current version, and do not delete it
from an `afterDelete` hook unless your application maintains a separate, authoritative ownership
model.
:::

## Upload compensation

This retention rule is separate from **upload compensation**. When an operation has just written a
new source and variants but fails to create their owning document, the upload/import path attempts
to delete those newly written objects. That rollback knows which objects the failed operation
created; soft delete has no equivalent proof of exclusive ownership.

## Variant metadata and regeneration

Persisted `variants` metadata is enough to read the generated objects, but it is not a complete
regeneration recipe. It records names, paths, dimensions, and formats, not every requested bound,
fit, quality, or processor/version that produced the bytes. Changing `UploadConfig.sizes` does not
rewrite historical media. [Issue #72](https://github.com/Byline-CMS/bylinecms.dev/issues/72) owns
the design for recipe persistence, shared-reference analysis,
regeneration compatibility, retry/idempotency, and eventual cleanup. Until that design is approved,
sources and persisted variants have the same indefinite retention behavior.

## Current limitations

- **No reference-safe purge or general regeneration contract.** Soft-deleted sources and variants
  remain stored because immutable versions and duplicated documents can share their paths, and
  legacy variant rows do not retain a complete generation recipe. [Issue #72](https://github.com/Byline-CMS/bylinecms.dev/issues/72)
  tracks the required design.
