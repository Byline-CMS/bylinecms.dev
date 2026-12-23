/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

/**
 * Pure precedence resolver for the collection list view's page size and
 * sort — extracted from the list server fn so the chain is testable
 * without a database:
 *
 *   URL params → user preference → configured defaultSort → storage
 *   default (created_at desc, expressed as "no sort spec")
 *
 * `orderable: true` collections sort by the drag order (`order_key asc`)
 * and never take sort preferences or a configured default — but explicit
 * URL params still win (a shared sorted link opens as sent), and a
 * page-size preference still applies.
 *
 * A preference `order` naming a field that is no longer sortable on the
 * collection is skipped (not an error): the schema may have moved on
 * since the preference was written.
 */

import type { CollectionAdminConfig } from '@byline/core'
import { CONFIGURABLE_DOCUMENT_SORT_NAMES, fieldTypeToStore } from '@byline/core'

/**
 * Store types whose value column supports ORDER BY. Structure fields
 * (group/array/blocks) and json/file/relation fields are excluded — a
 * preference naming one (hand-edited, or stale after a schema change)
 * must be skipped rather than sent to the sort compiler.
 */
const SORTABLE_STORE_TYPES: ReadonlySet<string> = new Set([
  'text',
  'numeric',
  'boolean',
  'datetime',
])

/**
 * The field names a stored sort preference may legitimately name: fields
 * whose store type carries an orderable scalar column, plus the document
 * system columns.
 */
export function sortableFieldNames(fields: Array<{ name: string; type: string }>): string[] {
  return [
    ...fields
      .filter((f) => SORTABLE_STORE_TYPES.has(fieldTypeToStore[f.type]?.storeType ?? ''))
      .map((f) => f.name),
    'created_at',
    'updated_at',
  ]
}

/**
 * Field names a configured `defaultSort` may name — the same rule the admin
 * config's boot validation applies (`validate-admin-configs.ts`, rule 7): any
 * top-level schema field, plus the document columns `createdAt` and
 * `updatedAt`. Deliberately broader than {@link sortableFieldNames}, which
 * guards hand-editable stored preferences.
 */
export function defaultSortFieldNames(fields: Array<{ name?: string }>): string[] {
  return [
    ...fields.flatMap((f) => (typeof f.name === 'string' ? [f.name] : [])),
    ...CONFIGURABLE_DOCUMENT_SORT_NAMES,
  ]
}

/**
 * Resolve the configured default sort for the list read. The server's own
 * admin config wins when its runtime has registered one; otherwise the
 * `defaultSort` the route loader sent stands in. The admin registry on the
 * server is filled only after its runtime has rendered an admin route, so
 * without the loader's copy a cold server would silently ignore the
 * collection's `defaultSort`. A loader-sent field is accepted under the same
 * rule boot validation applies to the admin config (see
 * {@link defaultSortFieldNames}), so a cold and a warm server sort alike.
 */
export function resolveConfiguredSort(
  adminConfig: Pick<CollectionAdminConfig, 'defaultSort'> | null,
  requested: { order?: unknown; desc?: unknown } | null | undefined,
  allowedFields: string[]
): { order: string; desc: boolean } | undefined {
  if (adminConfig?.defaultSort != null) {
    return {
      order: String(adminConfig.defaultSort.field),
      desc: adminConfig.defaultSort.direction === 'desc',
    }
  }
  if (
    requested != null &&
    typeof requested.order === 'string' &&
    allowedFields.includes(requested.order)
  ) {
    return { order: requested.order, desc: requested.desc === true }
  }
  return undefined
}

export interface ListViewPreferenceValue {
  page_size?: number
  order?: string
  desc?: boolean
}

export interface ResolveListViewStateInput {
  params: { page_size?: number; order?: string; desc?: boolean }
  preference: ListViewPreferenceValue | null
  orderable: boolean
  /** Field names valid as a sort column (collection fields + system columns). */
  sortableFields: string[]
  /**
   * Whether the collection can sort by a name taken from the URL. Omitted in
   * tests that do not exercise it, in which case every name is accepted.
   */
  isSortable?: (name: string) => boolean
  configuredSort?: { order: string; desc: boolean }
}

export interface ResolvedListViewState {
  pageSize: number
  /** Sort spec for `CollectionHandle.find`; undefined → storage default. */
  sort?: Record<string, 'asc' | 'desc'>
  /** Effective sort echoed through `meta.order` / `meta.desc` for the header indicator. */
  metaOrder?: string
  metaDesc?: boolean
}

export function resolveListViewState(input: ResolveListViewStateInput): ResolvedListViewState {
  const { params, preference, orderable, sortableFields, configuredSort } = input

  // Defensive clamp at read time — the write path validates 1–100, but a
  // hand-edited row must degrade to the default, not a absurd page.
  const rawPrefPageSize = preference?.page_size
  const prefPageSize =
    typeof rawPrefPageSize === 'number' &&
    Number.isInteger(rawPrefPageSize) &&
    rawPrefPageSize >= 1 &&
    rawPrefPageSize <= 100
      ? rawPrefPageSize
      : undefined
  const pageSize = params.page_size ?? prefPageSize ?? 15

  // Explicit URL params always win. Semantics preserved from the original
  // inline code: an omitted `desc` alongside an explicit `order` sorts
  // descending, and the meta echo passes the raw param values through.
  //
  // A URL can name anything. An order the collection cannot sort by is
  // ignored here, so an outdated or hand-edited link falls through to the
  // stored preference and the configured default. Without this the read
  // would order by creation time while the header showed the bogus column,
  // and under strict query validation it would fail.
  if (params.order && (input.isSortable == null || input.isSortable(params.order))) {
    return {
      pageSize,
      sort: { [params.order]: params.desc === false ? 'asc' : 'desc' },
      metaOrder: params.order,
      metaDesc: params.desc,
    }
  }

  if (orderable) {
    return { pageSize, sort: { order_key: 'asc' } }
  }

  const rawPrefOrder = preference?.order
  const prefOrder =
    typeof rawPrefOrder === 'string' && sortableFields.includes(rawPrefOrder)
      ? rawPrefOrder
      : undefined
  if (prefOrder != null) {
    const desc = preference?.desc === true
    return {
      pageSize,
      sort: { [prefOrder]: desc ? 'desc' : 'asc' },
      metaOrder: prefOrder,
      metaDesc: desc,
    }
  }

  if (configuredSort != null) {
    return {
      pageSize,
      sort: { [configuredSort.order]: configuredSort.desc ? 'desc' : 'asc' },
      metaOrder: configuredSort.order,
      metaDesc: configuredSort.desc,
    }
  }

  return { pageSize }
}
