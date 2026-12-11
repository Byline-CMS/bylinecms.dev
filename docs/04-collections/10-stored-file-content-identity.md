---
title: "Stored-file content identity"
path: "stored-file-content-identity"
summary: "The provider-contract reference for stored-file content identity: `fileHash`, `storageValidator`, provider `download` and `head`, verified reads, the trust boundary, backfill, and persistence."
---

# Stored-file content identity

Companions:
- [File / Media Uploads](./06-file-media-uploads.md) — the upload pipeline that computes `fileHash`, records `storageValidator`, and returns the `StoredFileValue` these values live on.
- [Immutable media retention](./11-immutable-media-retention.md) — why a stored path can be shared by several document versions, which matters when you verify or backfill by path.
- [Extraction provider contract](../06-search/10-extraction-provider-contract.md) — every outcome and rule of `readVerifiedSource` and `probeVerifiedSource`.
- [Attachment extraction for search](../06-search/07-attachment-extraction.md) — how extraction uses verified reads and source identity.
- [Configuration API](../10-api-reference/01-configuration.md#serverconfig) — `ServerConfig.storage`, the installation-wide provider whose `download` and `head` methods this document describes.

## Overview

Every upload through Byline's field-upload service records a content identity on the file's `StoredFileValue`, the value that [File / Media Uploads](./06-file-media-uploads.md) describes: a SHA-256 `fileHash` of the stored bytes and, when the storage provider issues one, a `storageValidator` that identifies the stored version. This document is the reference for that contract: the storage provider's optional `download` and `head` methods, verified reads through the server-only `@byline/core/stored-files` entry, the trust boundary, the backfill for files uploaded earlier, and the columns that persist identity. Read it when you are writing or auditing a storage provider, building an extraction worker or a fixity job, or checking whether a stored file has changed.

---

## Quick reference

Each entry is the minimal shape for one task, followed by a link to the section that holds the full contract.

### 1. Check whether a stored file has changed

Compare the validator recorded on the file with the provider's current one. Read
the bytes with `download`, which returns them together with their own validator,
when you need content you can trust.

**Edit:** your server-side code (an extraction cache, a fixity job).

```ts
import { isSameStorageValidator } from '@byline/core'

const file = doc.fields.attachment // StoredFileValue
if (!file.fileHash || !file.storageValidator) throw new Error('No content identity recorded')

const current = await storage.head?.(file.storagePath)
const unchanged =
  current != null && isSameStorageValidator(current.validator, file.storageValidator)

// Read only the recorded version; fails with ERR_STORAGE_PRECONDITION otherwise.
const read = await storage.download?.(file.storagePath, { expect: file.storageValidator })
```

→ [Content identity](#content-identity)

### 2. Record identity for files uploaded before it existed

Uploads made before content identity shipped have no `fileHash`. Run the
backfill script once per storage provider; it is idempotent and safe to re-run.

:::warning[Every mode of the script can change the database at startup]
The reference script imports `byline/server.config.ts` before it reads its flags, and that module applies any pending search and analytics migrations as a startup step. This happens in every mode, including `--dry-run` and `--verify`. Those two modes leave the file-identity columns unchanged, but running the script is not a read-only operation on the database.
:::

**Edit:** nothing — run `apps/webapp/byline/scripts/backfill-file-identity.ts`.

```sh
cd apps/webapp
pnpm tsx byline/scripts/backfill-file-identity.ts --dry-run
pnpm tsx byline/scripts/backfill-file-identity.ts --collection media   # one collection first
pnpm tsx byline/scripts/backfill-file-identity.ts                      # everything
pnpm tsx byline/scripts/backfill-file-identity.ts --verify             # re-hash and report; changes no identity rows
```

→ [Backfill and verification](#backfill-and-verification)

---

## Content identity

A stored file carries two identity values. They answer different questions and are never compared with each other.

| Value | What it identifies | Shape |
|---|---|---|
| `fileHash` | The **content**: SHA-256 of the original object's bytes. Two files with the same hash have the same bytes. | 64 lower-case hexadecimal characters |
| `storageValidator` | One **stored version** of the object, as the provider names it. Its only use is equality: "is the object at this path still the version I recorded?" | `{ kind: string; value: string }` |

Byline computes `fileHash` itself, in the same pass that hands the bytes to the provider, so every provider gets it without an extra read. Providers must store the original bytes verbatim, so the hash of the received bytes is also the hash of the stored object. Image variants are separate objects and have no hash. When a value is unknown it is **absent** — never `null` or an empty string — and code that needs identity must treat absence as an error, not as a match. The write-side Zod schema rejects an empty or malformed `fileHash`.

The built-in providers issue these validator kinds:

| Provider | Kind | Value |
|---|---|---|
| `@byline/storage-local` | `local-stat` | `<dev>:<ino>:<mtimeNs>:<size>` of the stored file |
| `@byline/storage-s3` | `s3-version` | The object's `VersionId`, when the bucket is versioned |
| `@byline/storage-s3` | `s3-etag` | A strong `ETag` without its quotes, when there is no usable version id |

An S3 `VersionId` of `"null"` — what a never-versioned or versioning-suspended bucket reports — is never used, because successive writes to one key keep that id while the bytes change. A weak ETag (`W/"…"`) is never used either. An ETag is not a content digest: multipart uploads and server-side encryption give ETags that are not the MD5 of the object.

### Reading the bytes: `download` and `head`

`IStorageProvider` has two optional read methods. Both built-in providers implement them; a custom provider may not, so feature-detect them as you do `move` and `exists`.

```ts
download?(storagePath: string, options?: { expect?: StorageValidator; signal?: AbortSignal })
  : Promise<{ body: NodeJS.ReadableStream; validator: StorageValidator; size?: number } | null>

head?(storagePath: string): Promise<{ validator: StorageValidator; size?: number } | null>
```

- **`download` is a bound read.** The validator it returns comes from the same request (S3) or the same open file handle (local), so it describes exactly the bytes in `body` — even if the object is replaced while you read. It never returns bytes without a validator. Without `expect`, it resolves `null` when no object exists and fails with `ERR_STORAGE` (`details.reason: 'validator-unavailable'`) when the object has no usable validator. With `expect`, those two cases fail with `ERR_STORAGE_PRECONDITION` instead (`missing` and `unestablishable`), as the table below shows.
- **`head` is a change probe, not a provenance source.** The object can change after `head` returns; use `download` when bytes and validator must belong together.
- **`expect` is fail-closed.** With `expect`, the provider exposes the body only when it has established that the current object carries a token of `expect.kind` equal to `expect.value`. The returned `validator` is always the provider's canonical one and may be of a different kind — an `s3-etag` expectation can match a bucket that has since enabled versioning and return an `s3-version` validator. Otherwise the call fails with `ERR_STORAGE_PRECONDITION` and exposes nothing:

| `details.reason` | Meaning |
|---|---|
| `changed` | The object's token of that kind is now different. |
| `unsupported-kind` | The provider does not issue that kind. Checked before any request. |
| `unestablishable` | The kind is supported, but the object has no usable token of it — for example an `s3-version` expectation after versioning was suspended. |
| `missing` | No object exists at the path. |

When a provider lacks one of these capabilities:

| Missing | Effect |
|---|---|
| `head` | No cheap change probe. Use `download` with `expect` (it streams only on a match) or re-hash. Uploads, bound reads and the backfill are unaffected. |
| `download` | No bound reads; backfill and verification refuse to run, so legacy rows stay without identity. New uploads still record `fileHash`. |
| A validator from `upload` or `move` | Those operations record `fileHash` but no `storageValidator`; detecting a change then needs a re-hash. The backfill does not depend on it — it records the validator `download` returns. |

Each capability stands alone: a provider with only `upload`, `delete` and `getUrl` still gets a `fileHash` on every new upload.

### Verified reads for derived work

When you derive something from a file, such as extracted text, read it through `readVerifiedSource` from the server-only entry `@byline/core/stored-files`. It wraps `download`: it reads the complete body, hashes it, and exposes the bytes only when the hash equals the saved `fileHash`.

```ts
import { probeVerifiedSource, readVerifiedSource } from '@byline/core/stored-files'

const read = await readVerifiedSource(storage, file) // file is a StoredFileValue
if (read.status === 'verified') {
  try {
    await useTheBytes(read.body.stream())
    await saveEvidence(read.evidence)
  } finally {
    await read.body.dispose()
  }
}

// Later: has the object changed since that read?
const probe = await probeVerifiedSource(storage, file.storagePath, read.status === 'verified' ? read.evidence : null)
```

A saved validator that no longer matches leads to one unconditional read, because a changed token does not prove changed content. The hash decides. A different hash is reported as `hash-mismatch`, with what was observed, and no bytes are exposed. The read never writes to storage or changes the saved value.

`probeVerifiedSource` compares `head` with the validator in the read's evidence, not the one saved on the document, so a copied value cannot stand in for verification. A provider without `head` gives `unprobed`, which is reduced assurance rather than `unchanged`: you may reuse earlier work, but only a separate verify run, described under [Backfill and verification](#backfill-and-verification), then detects a same-path replacement.

Every outcome and rule is listed in the [extraction provider contract](../06-search/10-extraction-provider-contract.md#readverifiedsource), and [Attachment extraction for search](../06-search/07-attachment-extraction.md#source-identity) explains how extraction uses them. Both helpers are provisional.

### Writes, moves and what the guarantee covers

`@byline/storage-local` never modifies a stored file in place: uploads write a new file beside the target and rename it over the path. `move` first renames the source to a private name — which takes exactly the file that is there at that moment — reads its validator, and then renames it onto the destination. Across filesystems (`EXDEV`) it copies to a temporary file beside the destination, renames that into place, and removes only the private copy, so a file uploaded to the source path meanwhile is never deleted. If a move fails before the destination is written, the provider puts the source back, or throws `ERR_STORAGE` naming the path that still holds the content. The local guarantee covers Byline's own writers: a process outside Byline that writes into a stored file in place can change bytes under an open reader.

### Trust boundary

Byline's admin user interface uploads a file, receives the `StoredFileValue`, and sends it back inside the document on save; the server persists what the client sends, as it already does for `storagePath`. A saved `fileHash` or `storageValidator` is therefore as trustworthy as the editor's write permission on that collection. When you need assurance, re-hash through `download` — the backfill's verify mode does exactly that.

### Backfill and verification

Files uploaded before content identity shipped have no `fileHash`. `backfillStoredFileIdentity` from the server-only entry `@byline/core/stored-files` fills them, and the reference script `apps/webapp/byline/scripts/backfill-file-identity.ts` wraps it (flags `--verify`, `--collection <path>`, `--dry-run`, `--limit <n>`, `--batch-size <n>`).

- **Fill** (default) selects storage paths with no hash, written by the configured provider (and one collection, with `--collection`). It reads each path once with `download`, hashes it, and records the hash and the bound validator on every row for that path that still has no hash. It never overwrites a recorded hash, so it is idempotent and an interrupted run resumes cleanly. Rows written by another provider are not selected; an installation that has used several providers runs it once with each configured.
- **Verify** (`--verify`) re-hashes paths that already have a hash and reports each recorded hash as matched or mismatched. It changes no file-identity row.
- **Legacy-null policy.** A missing object or a read failure leaves the rows without identity and is reported. A provider without `download` makes the run refuse to start.
- **Historical versions.** Backfill hashes the bytes present now. Where an older version's object was later replaced at the same path, the recorded hash describes the current bytes — which the recorded validator identifies — not the historical ones, which an unversioned store cannot recover.

The reference script imports `byline/server.config.ts` before it parses its flags. That module applies pending search and analytics migrations when it loads, so every mode, including `--dry-run` and `--verify`, can modify the database at startup. Calling `backfillStoredFileIdentity` from your own code does not run those migrations; only the bootstrap does.

Storage paths, provider names and recorded digests compare **exactly** (bytes, not collation): `a.pdf` and `a.pdf ` are different paths, and `LOCAL` is not `local`.

### Persistence

`byline_store_file` stores the hash in `file_hash` and the validator in the pair `storage_validator_kind` (`varchar(32)`) / `storage_validator_value` (`varchar(1024)`), both `NULL` when unknown. For upgrades, follow the [CLI storage upgrade procedure](../01-getting-started/02-cli.md#fresh-baselines-rebuilds-and-upgrades). The legacy scripts that introduced the columns were `packages/db-postgres/sql/0015_add-stored-file-validator.sql` or `packages/db-mysql/sql/0010_add-stored-file-validator.sql`.

---

## Current limitations

- **Variants have no content identity.** `fileHash` and `storageValidator` cover the original
  object only; generated variants are not hashed.
- **Content identity is client-supplied on save.** See [Trust boundary](#trust-boundary).
- **Upload receipts are not shipped.** A server-issued receipt for an upload, which a later document save could validate to bind the saved stored-file value to an upload the server performed, is tracked in [issue #108](https://github.com/Byline-CMS/bylinecms.dev/issues/108).

## Code map

| Concern | Location |
|---|---|
| Storage provider interface (incl. `download` / `head`, `StorageValidator`) | `packages/core/src/@types/storage-types.ts` |
| Content hashing (browser-safe) | `packages/core/src/storage/content-hash.ts` |
| Stream hashing and backfill (`@byline/core/stored-files`) | `packages/core/src/storage/stored-files-server.ts` |
| Verified source read and probe (`@byline/core/stored-files`) | `packages/core/src/storage/verified-read.ts` |
| Storage provider conformance suite | `packages/storage-conformance/src/index.ts` |
| Backfill adapter primitives | `packages/db-postgres/src/modules/storage/stored-files.ts`, `packages/db-mysql/src/modules/storage/stored-files.ts` |
| Backfill script (reference) | `apps/webapp/byline/scripts/backfill-file-identity.ts` |
