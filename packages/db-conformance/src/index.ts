/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import type { AdminStore } from '@byline/admin'
import type { CollectionDefinition, IDbAdapter, ISchedulerStore } from '@byline/core'
import { afterAll, beforeAll } from 'vitest'

import { adminStoreSuite } from './suites/admin-store.js'
import { auditSuite } from './suites/audit.js'
import { authMaintenanceSuite } from './suites/auth-maintenance.js'
import { blockLabelLifecycleSuite } from './suites/block-label-lifecycle.js'
import { blockLabelStorageSuite } from './suites/block-label-storage.js'
import { countersSuite } from './suites/counters.js'
import { deleteLocaleSuite } from './suites/delete-locale.js'
import { documentAvailableLocalesSuite } from './suites/document-available-locales.js'
import { documentPathsSuite } from './suites/document-paths.js'
import { documentRevisionsSuite } from './suites/document-revisions.js'
import { documentTreeSuite } from './suites/document-tree.js'
import { documentTreeAuditSuite } from './suites/document-tree-audit.js'
import { editableSnapshotsSuite } from './suites/editable-snapshots.js'
import { fieldTypesSuite } from './suites/field-types.js'
import { findDocumentsListSuite } from './suites/find-documents-list.js'
import { findDocumentsSortSuite } from './suites/find-documents-sort.js'
import { guardedSavesSuite } from './suites/guarded-saves.js'
import { localeFallbackSuite } from './suites/locale-fallback.js'
import { localeQuerySemanticsSuite } from './suites/locale-query-semantics.js'
import { localeVisibilitySuite } from './suites/locale-visibility.js'
import { localizedToggleSuite } from './suites/localized-toggle.js'
import { passkeysNativeSuite } from './suites/passkeys-native.js'
import { passkeysPersistenceSuite } from './suites/passkeys-persistence.js'
import { publishSchedulesSuite } from './suites/publish-schedules.js'
import { restoreSuite } from './suites/restore.js'
import { scheduledStructuralRevisionsSuite } from './suites/scheduled-structural-revisions.js'
import { schedulerSuite } from './suites/scheduler.js'
import { sessionRevocationSuite } from './suites/session-revocation.js'
import { singleReadParitySuite } from './suites/single-read-parity.js'
import { singletonLifecycleSuite } from './suites/singleton-lifecycle.js'
import { singletonMappingSuite } from './suites/singleton-mapping.js'
import { storedFileIdentitySuite } from './suites/stored-file-identity.js'
import { structuralLocaleWritesSuite } from './suites/structural-locale-writes.js'
import { systemFieldsDirectWriteSuite } from './suites/system-fields-direct-write.js'
import { transactionsSuite } from './suites/transactions.js'
import { unavailableBlocksSuite } from './suites/unavailable-blocks.js'
import { versioningSuite } from './suites/versioning.js'

export {
  type ClassifyErrorContractCase,
  runClassifyErrorContract,
} from './classify-error-contract.js'
/**
 * Named per-suite exports, additive alongside `runAdapterConformanceSuite`
 * below. An adapter mid-port (see `packages/db-mysql/tests/conformance.integration.test.ts`)
 * registers only the suites its current task has turned green, one `import`
 * per suite, instead of the full `runAdapterConformanceSuite` — which would
 * otherwise pull in every suite (including ones the adapter can't pass yet)
 * and turn `pnpm test:integration` red for the whole of the port. Once an
 * adapter passes every suite, its entry file switches to
 * `runAdapterConformanceSuite(hooks)` and drops these individual imports —
 * see the `db-postgres` conformance entry for the target shape.
 */
export { adminStoreSuite } from './suites/admin-store.js'
export { auditSuite } from './suites/audit.js'
export { countersSuite } from './suites/counters.js'
export { deleteLocaleSuite } from './suites/delete-locale.js'
export { documentAvailableLocalesSuite } from './suites/document-available-locales.js'
export { documentPathsSuite } from './suites/document-paths.js'
export { documentTreeSuite } from './suites/document-tree.js'
export { documentTreeAuditSuite } from './suites/document-tree-audit.js'
export { fieldTypesSuite } from './suites/field-types.js'
export { findDocumentsSortSuite } from './suites/find-documents-sort.js'
export { localeFallbackSuite } from './suites/locale-fallback.js'
export { restoreSuite } from './suites/restore.js'
export { schedulerSuite } from './suites/scheduler.js'
export { singletonLifecycleSuite } from './suites/singleton-lifecycle.js'
export { singletonMappingSuite } from './suites/singleton-mapping.js'
export { storedFileIdentitySuite } from './suites/stored-file-identity.js'
export { systemFieldsDirectWriteSuite } from './suites/system-fields-direct-write.js'
export { transactionsSuite } from './suites/transactions.js'
export { versioningSuite } from './suites/versioning.js'

/**
 * The seam a database adapter implements to run the shared behavioural
 * conformance suite against its own test database. `@byline/db-postgres`
 * consumes this today; a future `@byline/db-mysql` (or any other
 * `IDbAdapter` implementation) consumes the exact same suites by supplying
 * its own hooks.
 */
export interface ConformanceHooks {
  /** Seed a source-locale fixture; callers supply equally complete locale maps. */
  seedDocumentSourceLocale(documentId: string, locale: string): Promise<void>
  /**
   * Test-only: set the given document versions' `created_at` to one instant,
   * so ordering cases can create genuine ties. Optional — the cases that need
   * it are not registered for an adapter that omits it.
   */
  setVersionCreatedAt?(versionIds: string[], createdAt: Date): Promise<void>
  /** Test-only interposition between source SELECT and field reconstruction. */
  withSourceReadBarrier<T>(writer: () => Promise<void>, read: () => Promise<T>): Promise<T>
  observeRevisionContention?: SingletonContentionObserver
  revisionTestTools?: {
    makeScheduleDue(documentId: string): Promise<void>
    withShortLockWait<T>(work: () => Promise<T>): Promise<T>
    setRevision(documentId: string, revision: number): Promise<void>
    readRevision(documentId: string): Promise<number>
  }
  /**
   * Construct the adapter under test against the test database. Called once
   * per suite (~14× per run — see `runAdapterConformanceSuite` below), all of
   * which share the single `teardown()` call at the end of the run.
   * Implementations should memoise their connection pool across calls (open
   * it once, reuse it) rather than opening a fresh pool per call, to avoid
   * leaking pools until teardown.
   *
   * The adapter returned here must implement `classifyError` (optional on
   * `IDbAdapter`, but required to run this suite) — the `document-paths`
   * suite asserts it directly.
   */
  createAdapter(collections: readonly CollectionDefinition[]): Promise<IDbAdapter>
  /**
   * Construct the adapter under test, through its production factory, on a
   * dedicated pool of exactly one connection. An operation that holds a
   * connection (a lifecycle write transaction) and then asks the pool for a
   * second one cannot complete on this adapter, so a test that runs it here
   * proves the operation never needs a spare connection. The suite bounds
   * each such operation with its own timer, because some drivers queue a
   * second request indefinitely instead of timing out. `close()` ends the
   * dedicated pool; the suite calls it in its `afterAll`.
   *
   * `options.defaultContentLocale` builds the adapter for an installation
   * whose default content locale is not the test default (`'en'`).
   */
  createSingleConnectionAdapter(
    collections: readonly CollectionDefinition[],
    options?: { defaultContentLocale?: string }
  ): Promise<{ adapter: IDbAdapter; close(): Promise<void> }>
  /** Bring the test DB to current schema (idempotent). Called once per run. */
  migrate(): Promise<void>
  /** Truncate all Byline tables. Called once per suite, from each suite's `beforeAll`. */
  truncate(): Promise<void>
  /** Close pools/connections. */
  teardown(): Promise<void>
  /**
   * Construct the `AdminStore` bundle (admin users/roles/permissions/
   * preferences/refresh-tokens repositories, from `@byline/admin`) wired
   * against the same test database `createAdapter` uses. Optional — an
   * adapter without admin-store support simply omits this hook, and the
   * admin-store conformance suites are not registered at all (no
   * `describe`/`it` blocks exist for them, so they never show up as
   * skipped). Adapters that do provide it run every admin-store suite with
   * zero skips.
   */
  createAdminStore?(): Promise<AdminStore>

  /**
   * Construct the adapter's `ISchedulerStore` against the same test database.
   * Optional — an adapter without scheduler support omits it and the scheduler
   * suite is not registered at all, so it never appears as skipped.
   *
   * An adapter that provides this hook must also provide
   * `observeSchedulerContention`. The scheduler suite uses that observer to
   * prove its claim and reconciliation races exercised more than one physical
   * database connection instead of passing through a one-connection pool by
   * accidental serialization.
   */
  createSchedulerStore?(): Promise<ISchedulerStore>

  /**
   * Run one scheduler operation while observing the adapter's physical
   * database-connection lifecycle. `maxConcurrentConnections` is the peak
   * number of simultaneously checked-out connections during `operation`.
   *
   * This is test-harness instrumentation, not a production adapter API. It is
   * required whenever `createSchedulerStore` is present because the two race
   * tests are otherwise vacuous against a pool limited to one connection.
   */
  observeSchedulerContention?: SchedulerContentionObserver

  /**
   * Observe physical connection overlap during scheduled-publication claim
   * races. Required by `publishSchedulesSuite`; separate from the scheduler
   * observer so neither suite silently depends on an incidental hook name.
   */
  observePublishScheduleContention?: SchedulerContentionObserver

  /** Physical-connection overlap for passkey consumption and first-handle allocation. */
  observePasskeyContention?: SingletonContentionObserver

  /** Observe committed privileged-removal audit rows through an independent connection. */
  readPasskeyAudit?(
    actorId: string
  ): Promise<Array<{ actorId: string | null; action: string; after: unknown }>>

  /** Deterministic physical-connection barrier for singleton first-save races. */
  observeSingletonContention?: SingletonContentionObserver
}

export interface SchedulerContentionObservation<T> {
  result: T
  maxConcurrentConnections: number
}

export type SchedulerContentionObserver = <T>(
  operation: () => Promise<T>
) => Promise<SchedulerContentionObservation<T>>

/**
 * Observe a singleton first-save race and expose a deterministic barrier that
 * resolves only after two physical database connections are checked out.
 */
export type SingletonContentionObserver = <T>(
  operation: (waitForTwoConnections: () => Promise<void>) => Promise<T>
) => Promise<SchedulerContentionObservation<T>>

/**
 * Register the full storage conformance suite against `hooks`. Each suite is
 * an independent top-level `describe` block; its own `beforeAll` calls
 * `hooks.truncate()` before building its fixtures, so suites are isolated
 * from one another the same way the original per-file integration tests
 * were isolated by `_per-file-setup.ts`'s per-file truncate — the boundary
 * simply moved from "per file" to "per suite" now that every suite runs
 * inside one vitest file. Vitest runs sibling top-level `describe` blocks
 * sequentially (one block's `beforeAll`/tests/`afterAll` complete before the
 * next block's `beforeAll` starts), so truncating at the top of a suite's
 * `beforeAll` only ever discards the previous suite's already-finished data.
 *
 * `migrate()` runs once before any suite (idempotent — safe alongside a
 * consumer's own global migration step) and `teardown()` runs once after
 * every suite has finished, closing the adapter's pools/connections.
 */
export function runAdapterConformanceSuite(hooks: ConformanceHooks): void {
  beforeAll(async () => {
    await hooks.migrate()
  })

  afterAll(async () => {
    await hooks.teardown()
  })

  editableSnapshotsSuite(hooks)
  documentRevisionsSuite(hooks)
  guardedSavesSuite(hooks)
  scheduledStructuralRevisionsSuite(hooks)
  versioningSuite(hooks)
  fieldTypesSuite(hooks)
  findDocumentsSortSuite(hooks)
  findDocumentsListSuite(hooks)
  singleReadParitySuite(hooks)
  documentPathsSuite(hooks)
  documentTreeSuite(hooks)
  documentTreeAuditSuite(hooks)
  transactionsSuite(hooks)
  deleteLocaleSuite(hooks)
  documentAvailableLocalesSuite(hooks)
  systemFieldsDirectWriteSuite(hooks)
  restoreSuite(hooks)
  unavailableBlocksSuite(hooks)
  blockLabelStorageSuite(hooks)
  blockLabelLifecycleSuite(hooks)
  localeFallbackSuite(hooks)
  localeVisibilitySuite(hooks)
  localeQuerySemanticsSuite(hooks)
  localizedToggleSuite(hooks)
  structuralLocaleWritesSuite(hooks)
  auditSuite(hooks)
  countersSuite(hooks)
  singletonMappingSuite(hooks)
  singletonLifecycleSuite(hooks)
  storedFileIdentitySuite(hooks)
  adminStoreSuite(hooks)
  sessionRevocationSuite(hooks)
  passkeysPersistenceSuite(hooks)
  passkeysNativeSuite(hooks)
  authMaintenanceSuite(hooks)
  if (hooks.createSchedulerStore) {
    schedulerSuite(hooks)
  }
  publishSchedulesSuite(hooks)
}
