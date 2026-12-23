/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { describe, expect, it } from 'vitest'

import {
  type AdminResourceConfig,
  type CollectionAdminConfig,
  type CollectionDefinition,
  defineSingleton,
  defineSingletonAdmin,
} from '../@types/index.js'
import { validateAdminConfigs, validateBlockAdminConfigs } from './validate-admin-configs.js'

const collection: CollectionDefinition = {
  path: 'news',
  labels: { singular: 'News', plural: 'News' },
  useAsPath: 'title',
  fields: [
    { name: 'title', label: 'Title', type: 'text' },
    { name: 'summary', label: 'Summary', type: 'textArea' },
    { name: 'content', label: 'Content', type: 'richText' },
    { name: 'text1', label: 'Text 1', type: 'text' },
    { name: 'text2', label: 'Text 2', type: 'text' },
  ],
}

const baseAdmin: CollectionAdminConfig = {
  path: 'news',
  tabSets: [
    {
      name: 'main',
      tabs: [
        { name: 'details', label: 'Details', fields: ['title', 'summary', 'titles'] },
        { name: 'content', label: 'Content', fields: ['content'] },
      ],
    },
  ],
  rows: [{ name: 'titles', fields: ['text1', 'text2'] }],
  layout: { main: ['main'] },
}

const singleton = defineSingleton({
  path: 'site-settings',
  label: 'Site settings',
  fields: [
    { name: 'title', label: 'Title', type: 'text' },
    {
      name: 'seo',
      label: 'SEO',
      type: 'group',
      fields: [{ name: 'description', label: 'Description', type: 'textArea' }],
    },
  ],
})

describe('validateAdminConfigs', () => {
  it('accepts a valid admin config (baseline)', () => {
    expect(() => validateAdminConfigs([baseAdmin], [collection])).not.toThrow()
  })

  it('is a no-op when admins is undefined', () => {
    expect(() => validateAdminConfigs(undefined, [collection])).not.toThrow()
  })

  it('accepts a singleton admin config and dotted field override path', () => {
    const admin = defineSingletonAdmin(singleton, {
      fields: { 'seo.description': {} },
      layout: { main: ['title', 'seo'] },
    })

    expect(() => validateAdminConfigs([admin], [collection, singleton])).not.toThrow()
  })

  it('rejects an unknown singleton field override path at startup', () => {
    const admin = defineSingletonAdmin(singleton, { fields: { 'seo.missing': {} } })

    expect(() => validateAdminConfigs([admin], [collection, singleton])).toThrow(
      /does not resolve to a field declaration/
    )
  })

  it('rejects list-only singleton options from untyped callers', () => {
    const admin = {
      ...defineSingletonAdmin(singleton, {}),
      columns: [{ fieldName: 'title', label: 'Title' }],
    } as unknown as AdminResourceConfig

    expect(() => validateAdminConfigs([admin], [collection, singleton])).toThrow(
      /columns.*not allowed on a singleton admin config/
    )
  })

  it('rejects the collection-only lockPath option on a singleton from untyped callers', () => {
    const admin = {
      ...defineSingletonAdmin(singleton, {}),
      lockPath: true,
    } as unknown as AdminResourceConfig

    expect(() => validateAdminConfigs([admin], [collection, singleton])).toThrow(
      /lockPath.*not allowed on a singleton admin config/
    )
  })

  it('rejects a singleton admin config targeting a multi-collection', () => {
    const admin = { ...defineSingletonAdmin(singleton, {}), path: collection.path }

    expect(() => validateAdminConfigs([admin], [collection, singleton])).toThrow(
      /targets a collection definition/
    )
  })

  it('rejects a singleton admin config with no matching definition', () => {
    const admin = { ...defineSingletonAdmin(singleton, {}), path: 'missing-settings' }

    expect(() => validateAdminConfigs([admin], [collection, singleton])).toThrow(
      /no matching singleton definition/
    )
  })

  it('rejects a multi-collection admin config targeting a singleton', () => {
    const admin: CollectionAdminConfig = { path: singleton.path }

    expect(() => validateAdminConfigs([admin], [collection, singleton])).toThrow(
      /targets a singleton definition/
    )
  })

  // Rule 1 — path pairing.
  it('rejects an admin config whose path has no matching collection', () => {
    const orphan: CollectionAdminConfig = { path: 'nonexistent', layout: { main: [] } }
    expect(() => validateAdminConfigs([orphan], [collection])).toThrow(/no matching collection/)
  })

  // Rule 2 — placement bookkeeping.
  it('rejects an admin config that leaves a schema field unplaced', () => {
    const admin: CollectionAdminConfig = {
      ...baseAdmin,
      tabSets: [
        {
          name: 'main',
          tabs: [
            // omit 'summary' from the details tab
            { name: 'details', label: 'Details', fields: ['title', 'titles'] },
            { name: 'content', label: 'Content', fields: ['content'] },
          ],
        },
      ],
    }
    expect(() => validateAdminConfigs([admin], [collection])).toThrow(/"summary" is not placed/)
  })

  it('rejects placing the same schema field twice', () => {
    const admin: CollectionAdminConfig = {
      ...baseAdmin,
      layout: { main: ['main'], sidebar: ['title'] },
    }
    expect(() => validateAdminConfigs([admin], [collection])).toThrow(/placed more than once/)
  })

  // Rule 3 — name resolution + path rejection.
  it('rejects unknown names in a layout region', () => {
    const admin: CollectionAdminConfig = {
      ...baseAdmin,
      layout: { main: ['main', 'doesNotExist'] },
    }
    expect(() => validateAdminConfigs([admin], [collection])).toThrow(
      /"doesNotExist", which is neither a top-level schema field nor a declared primitive/
    )
  })

  it("rejects 'path' in layout.sidebar with a useAsPath hint", () => {
    const admin: CollectionAdminConfig = {
      ...baseAdmin,
      layout: { main: ['main'], sidebar: ['path'] },
    }
    expect(() => validateAdminConfigs([admin], [collection])).toThrow(/useAsPath/)
  })

  it("rejects 'path' inside a tab", () => {
    const admin: CollectionAdminConfig = {
      ...baseAdmin,
      tabSets: [
        {
          name: 'main',
          tabs: [
            {
              name: 'details',
              label: 'Details',
              fields: ['title', 'summary', 'titles', 'path'],
            },
            { name: 'content', label: 'Content', fields: ['content'] },
          ],
        },
      ],
    }
    expect(() => validateAdminConfigs([admin], [collection])).toThrow(/useAsPath/)
  })

  // Rule 4 — collisions.
  it('rejects a primitive name that collides with a schema field', () => {
    const admin: CollectionAdminConfig = {
      ...baseAdmin,
      rows: [
        { name: 'titles', fields: ['text1', 'text2'] },
        // 'title' is also a schema field — collision
        { name: 'title', fields: ['summary'] },
      ],
    }
    expect(() => validateAdminConfigs([admin], [collection])).toThrow(
      /collides with a schema field/
    )
  })

  it('rejects two primitives sharing the same name', () => {
    const admin: CollectionAdminConfig = {
      ...baseAdmin,
      rows: [{ name: 'titles', fields: ['text1', 'text2'] }],
      groups: [{ name: 'titles', label: 'X', fields: ['summary'] }],
    }
    expect(() => validateAdminConfigs([admin], [collection])).toThrow(
      /collides with another primitive/
    )
  })

  // Rule 5 — nesting.
  it('rejects a row whose fields include a non-field primitive', () => {
    const admin: CollectionAdminConfig = {
      path: 'news',
      tabSets: [
        {
          name: 'main',
          tabs: [
            { name: 'details', label: 'Details', fields: ['title', 'summary', 'badRow'] },
            { name: 'content', label: 'Content', fields: ['content'] },
          ],
        },
      ],
      groups: [{ name: 'someGroup', fields: ['text1'] }],
      rows: [
        // Row contains a group name — illegal.
        { name: 'badRow', fields: ['text2', 'someGroup'] },
      ],
      layout: { main: ['main'] },
    }
    expect(() => validateAdminConfigs([admin], [collection])).toThrow(
      /can only contain schema field names/
    )
  })

  it('rejects a tab set referenced from inside a tab', () => {
    const admin: CollectionAdminConfig = {
      path: 'news',
      tabSets: [
        {
          name: 'inner',
          tabs: [{ name: 'a', label: 'A', fields: ['text1', 'text2'] }],
        },
        {
          name: 'outer',
          tabs: [
            // Embedding the inner tab set inside a tab is illegal.
            { name: 'wrapper', label: 'Wrapper', fields: ['title', 'summary', 'inner'] },
            { name: 'content', label: 'Content', fields: ['content'] },
          ],
        },
      ],
      layout: { main: ['outer'] },
    }
    expect(() => validateAdminConfigs([admin], [collection])).toThrow(/Tab sets are top-level only/)
  })

  it('rejects a tab set referenced from layout.sidebar', () => {
    const admin: CollectionAdminConfig = {
      ...baseAdmin,
      layout: { main: [], sidebar: ['main'] },
    }
    expect(() => validateAdminConfigs([admin], [collection])).toThrow(
      /Tab sets are only allowed in `layout.main`/
    )
  })

  it('rejects a group nested inside another group', () => {
    const admin: CollectionAdminConfig = {
      path: 'news',
      tabSets: [
        {
          name: 'main',
          tabs: [
            { name: 'details', label: 'Details', fields: ['title', 'summary', 'outer'] },
            { name: 'content', label: 'Content', fields: ['content'] },
          ],
        },
      ],
      groups: [
        { name: 'outer', label: 'Outer', fields: ['text1', 'inner'] },
        { name: 'inner', label: 'Inner', fields: ['text2'] },
      ],
      layout: { main: ['main'] },
    }
    expect(() => validateAdminConfigs([admin], [collection])).toThrow(/Groups do not nest/)
  })

  // Rule 6 — `fields` map sanity.
  it('rejects a `fields` map key that is not a schema field name', () => {
    const admin: CollectionAdminConfig = {
      ...baseAdmin,
      fields: { nonexistent: {} },
    }
    expect(() => validateAdminConfigs([admin], [collection])).toThrow(
      /does not resolve to a field declaration/
    )
  })

  // Rule 6 — dotted schema-path keys. A dedicated collection with nested
  // structure: files (array) → filesGroup (group) → leaf fields, plus a
  // blocks field to prove traversal through blocks is rejected.
  const nestedCollection: CollectionDefinition = {
    path: 'library',
    labels: { singular: 'Item', plural: 'Items' },
    useAsPath: 'title',
    fields: [
      { name: 'title', label: 'Title', type: 'text' },
      {
        name: 'files',
        label: 'Files',
        type: 'array',
        fields: [
          {
            name: 'filesGroup',
            type: 'group',
            fields: [
              { name: 'publicationFile', label: 'File', type: 'file' },
              { name: 'notes', label: 'Notes', type: 'richText' },
            ],
          },
        ],
      },
      {
        name: 'sections',
        label: 'Sections',
        type: 'blocks',
        blocks: [
          {
            blockType: 'proseBlock',
            fields: [{ name: 'body', label: 'Body', type: 'richText' }],
          },
        ],
      },
    ],
  } as CollectionDefinition
  const nestedAdmin = (fields: Record<string, object>): CollectionAdminConfig => ({
    path: 'library',
    fields: fields as CollectionAdminConfig['fields'],
  })

  it('accepts a dotted fields key through array and group declarations', () => {
    expect(() =>
      validateAdminConfigs([nestedAdmin({ 'files.filesGroup.notes': {} })], [nestedCollection])
    ).not.toThrow()
  })

  it('rejects a dotted fields key whose leaf does not exist', () => {
    expect(() =>
      validateAdminConfigs([nestedAdmin({ 'files.filesGroup.missing': {} })], [nestedCollection])
    ).toThrow(/does not resolve to a field declaration/)
  })

  it('rejects a dotted fields key that walks through a value field', () => {
    expect(() =>
      validateAdminConfigs([nestedAdmin({ 'title.anything': {} })], [nestedCollection])
    ).toThrow(/does not resolve to a field declaration/)
  })

  it('rejects a fields key carrying an item index', () => {
    expect(() =>
      validateAdminConfigs([nestedAdmin({ 'files[0].filesGroup.notes': {} })], [nestedCollection])
    ).toThrow(/index-free schema paths/)
  })

  it('rejects a fields key that traverses a blocks field', () => {
    expect(() =>
      validateAdminConfigs([nestedAdmin({ 'sections.body': {} })], [nestedCollection])
    ).toThrow(/blockAdmin/)
  })

  // Rule 7 — defaultSort sanity.
  it('accepts a defaultSort on a schema field', () => {
    const admin: CollectionAdminConfig = {
      ...baseAdmin,
      defaultSort: { field: 'title', direction: 'desc' },
    }
    expect(() => validateAdminConfigs([admin], [collection])).not.toThrow()
  })

  it('accepts a defaultSort on a document column', () => {
    const admin: CollectionAdminConfig = {
      ...baseAdmin,
      defaultSort: { field: 'updatedAt' },
    }
    expect(() => validateAdminConfigs([admin], [collection])).not.toThrow()
  })

  it('rejects path as a defaultSort or itemViewSort field', () => {
    for (const option of ['defaultSort', 'itemViewSort'] as const) {
      const admin = {
        ...baseAdmin,
        // The type no longer allows 'path'; a JavaScript host can still write it.
        [option]: { field: 'path' },
      } as unknown as CollectionAdminConfig
      expect(() => validateAdminConfigs([admin], [collection])).toThrow(
        new RegExp(`${option}\\.field "path" is not supported`)
      )
    }
  })

  it('rejects a defaultSort field that resolves to nothing', () => {
    const admin: CollectionAdminConfig = {
      ...baseAdmin,
      defaultSort: { field: 'nonexistent' },
    }
    expect(() => validateAdminConfigs([admin], [collection])).toThrow(
      /defaultSort\.field "nonexistent"/
    )
  })

  it('rejects a defaultSort direction outside asc/desc', () => {
    const admin: CollectionAdminConfig = {
      ...baseAdmin,
      defaultSort: { field: 'title', direction: 'sideways' as 'asc' },
    }
    expect(() => validateAdminConfigs([admin], [collection])).toThrow(
      /defaultSort\.direction must be 'asc' or 'desc'/
    )
  })

  it('rejects a defaultSort on an orderable collection', () => {
    const orderableCollection: CollectionDefinition = { ...collection, orderable: true }
    const admin: CollectionAdminConfig = {
      ...baseAdmin,
      defaultSort: { field: 'title' },
    }
    expect(() => validateAdminConfigs([admin], [orderableCollection])).toThrow(
      /not allowed on an orderable collection/
    )
  })

  // Rule 7 — itemViewSort shares the defaultSort rule set.
  it('accepts an itemViewSort on a schema field', () => {
    const admin: CollectionAdminConfig = {
      ...baseAdmin,
      itemViewSort: { field: 'title' },
    }
    expect(() => validateAdminConfigs([admin], [collection])).not.toThrow()
  })

  it('accepts independent defaultSort and itemViewSort', () => {
    const admin: CollectionAdminConfig = {
      ...baseAdmin,
      defaultSort: { field: 'updatedAt', direction: 'desc' },
      itemViewSort: { field: 'title' },
    }
    expect(() => validateAdminConfigs([admin], [collection])).not.toThrow()
  })

  it('rejects an itemViewSort field that resolves to nothing', () => {
    const admin: CollectionAdminConfig = {
      ...baseAdmin,
      itemViewSort: { field: 'nonexistent' },
    }
    expect(() => validateAdminConfigs([admin], [collection])).toThrow(
      /itemViewSort\.field "nonexistent"/
    )
  })

  it('rejects an itemViewSort direction outside asc/desc', () => {
    const admin: CollectionAdminConfig = {
      ...baseAdmin,
      itemViewSort: { field: 'title', direction: 'sideways' as 'asc' },
    }
    expect(() => validateAdminConfigs([admin], [collection])).toThrow(
      /itemViewSort\.direction must be 'asc' or 'desc'/
    )
  })

  it('rejects an itemViewSort on an orderable collection', () => {
    const orderableCollection: CollectionDefinition = { ...collection, orderable: true }
    const admin: CollectionAdminConfig = {
      ...baseAdmin,
      itemViewSort: { field: 'title' },
    }
    expect(() => validateAdminConfigs([admin], [orderableCollection])).toThrow(
      /not allowed on an orderable collection/
    )
  })

  // Layout omitted — bookkeeping skipped, primitive declarations still checked.
  it('skips placement bookkeeping when layout is omitted', () => {
    const admin: CollectionAdminConfig = {
      path: 'news',
      // No layout — renderer will synthesise a default.
    }
    expect(() => validateAdminConfigs([admin], [collection])).not.toThrow()
  })

  it('still rejects a primitive collision when layout is omitted', () => {
    const admin: CollectionAdminConfig = {
      path: 'news',
      rows: [
        { name: 'titles', fields: ['text1', 'text2'] },
        // 'title' is also a schema field — collision still caught.
        { name: 'title', fields: ['summary'] },
      ],
    }
    expect(() => validateAdminConfigs([admin], [collection])).toThrow(
      /collides with a schema field/
    )
  })
})

describe('validateBlockAdminConfigs', () => {
  const quoteBlock = {
    blockType: 'quoteBlock',
    fields: [
      { name: 'quoteText', label: 'Quote', type: 'richText' },
      { name: 'source', label: 'Source', type: 'text' },
    ],
  }

  const heroBlock = {
    blockType: 'heroBlock',
    fields: [{ name: 'heading', label: 'Heading', type: 'text' }],
  }

  const blockCollection: CollectionDefinition = {
    path: 'pages',
    labels: { singular: 'Page', plural: 'Pages' },
    useAsPath: 'title',
    fields: [
      { name: 'title', label: 'Title', type: 'text' },
      { name: 'content', label: 'Content', type: 'blocks', blocks: [quoteBlock] },
      {
        name: 'meta',
        label: 'Meta',
        type: 'group',
        fields: [
          // Blocks fields nested inside structure fields are still collected.
          { name: 'panels', label: 'Panels', type: 'blocks', blocks: [heroBlock] },
        ],
      },
    ],
  } as CollectionDefinition

  it('accepts a valid block admin config (baseline)', () => {
    expect(() =>
      validateBlockAdminConfigs(
        [{ blockType: 'quoteBlock', fields: { quoteText: {} } }],
        [blockCollection]
      )
    ).not.toThrow()
  })

  it('is a no-op when blockAdmins is undefined or empty', () => {
    expect(() => validateBlockAdminConfigs(undefined, [blockCollection])).not.toThrow()
    expect(() => validateBlockAdminConfigs([], [blockCollection])).not.toThrow()
  })

  // Rule 1 — block pairing.
  it('rejects an entry whose blockType matches no declared block', () => {
    expect(() =>
      validateBlockAdminConfigs([{ blockType: 'missingBlock' }], [blockCollection])
    ).toThrow(/no matching block/)
  })

  it('finds blocks declared inside nested structure fields', () => {
    expect(() =>
      validateBlockAdminConfigs(
        [{ blockType: 'heroBlock', fields: { heading: {} } }],
        [blockCollection]
      )
    ).not.toThrow()
  })

  // Rule 2 — uniqueness.
  it('rejects duplicate blockType entries', () => {
    expect(() =>
      validateBlockAdminConfigs(
        [{ blockType: 'quoteBlock' }, { blockType: 'quoteBlock' }],
        [blockCollection]
      )
    ).toThrow(/registered more than once/)
  })

  // Rule 3 — fields map sanity.
  it('rejects a fields key that is not a field of the block', () => {
    expect(() =>
      validateBlockAdminConfigs(
        [{ blockType: 'quoteBlock', fields: { doesNotExist: {} } }],
        [blockCollection]
      )
    ).toThrow(/does not resolve to a field declaration/)
  })

  // Rule 3 — dotted schema-path keys inside a block (array-in-block, the
  // FAQBlock shape).
  const faqBlock = {
    blockType: 'faqBlock',
    fields: [
      {
        name: 'faq',
        label: 'Questions',
        type: 'array',
        fields: [
          { name: 'question', label: 'Question', type: 'text' },
          { name: 'answer', label: 'Answer', type: 'richText' },
        ],
      },
    ],
  }

  const faqCollection: CollectionDefinition = {
    path: 'docs',
    labels: { singular: 'Doc', plural: 'Docs' },
    useAsPath: 'title',
    fields: [
      { name: 'title', label: 'Title', type: 'text' },
      { name: 'content', label: 'Content', type: 'blocks', blocks: [faqBlock] },
    ],
  } as CollectionDefinition

  it('accepts a dotted fields key addressing a field inside an array in the block', () => {
    expect(() =>
      validateBlockAdminConfigs(
        [{ blockType: 'faqBlock', fields: { 'faq.answer': {} } }],
        [faqCollection]
      )
    ).not.toThrow()
  })

  it('rejects a dotted fields key whose leaf is not declared in the block', () => {
    expect(() =>
      validateBlockAdminConfigs(
        [{ blockType: 'faqBlock', fields: { 'faq.missing': {} } }],
        [faqCollection]
      )
    ).toThrow(/does not resolve to a field declaration/)
  })

  it('rejects a block fields key carrying an item index', () => {
    expect(() =>
      validateBlockAdminConfigs(
        [{ blockType: 'faqBlock', fields: { 'faq[0].answer': {} } }],
        [faqCollection]
      )
    ).toThrow(/index-free schema paths/)
  })

  it('accepts the union of field names when a blockType appears in several collections', () => {
    const other: CollectionDefinition = {
      path: 'docs',
      labels: { singular: 'Doc', plural: 'Docs' },
      useAsPath: 'title',
      fields: [
        { name: 'title', label: 'Title', type: 'text' },
        {
          name: 'content',
          label: 'Content',
          type: 'blocks',
          blocks: [
            {
              blockType: 'quoteBlock',
              fields: [{ name: 'attribution', label: 'Attribution', type: 'text' }],
            },
          ],
        },
      ],
    } as CollectionDefinition
    expect(() =>
      validateBlockAdminConfigs(
        [{ blockType: 'quoteBlock', fields: { quoteText: {}, attribution: {} } }],
        [blockCollection, other]
      )
    ).not.toThrow()
  })
})

describe('validateAdminConfigs — collection groups', () => {
  const groups = [
    { name: 'media', label: 'Media' },
    { name: 'taxonomy', label: 'Taxonomies' },
  ]

  it('accepts a valid registry and a valid reference', () => {
    expect(() =>
      validateAdminConfigs([{ path: 'news', group: 'media' }], [collection], groups)
    ).not.toThrow()
  })

  it('accepts a collection with no group when a registry is declared', () => {
    expect(() => validateAdminConfigs([{ path: 'news' }], [collection], groups)).not.toThrow()
  })

  it('is a no-op when no registry and no group references are present', () => {
    expect(() => validateAdminConfigs([{ path: 'news' }], [collection])).not.toThrow()
  })

  it('rejects a duplicate group name', () => {
    expect(() =>
      validateAdminConfigs(
        [{ path: 'news' }],
        [collection],
        [
          { name: 'media', label: 'Media' },
          { name: 'media', label: 'Media Library' },
        ]
      )
    ).toThrow(/declared more than once/)
  })

  it('rejects a blank group name', () => {
    expect(() =>
      validateAdminConfigs([{ path: 'news' }], [collection], [{ name: '  ', label: 'Media' }])
    ).toThrow(/blank `name`/)
  })

  it('rejects a blank group label', () => {
    expect(() =>
      validateAdminConfigs([{ path: 'news' }], [collection], [{ name: 'media', label: '' }])
    ).toThrow(/blank `label`/)
  })

  it('rejects a group reference that names no declared group', () => {
    expect(() =>
      validateAdminConfigs([{ path: 'news', group: 'medai' }], [collection], groups)
    ).toThrow(/does not name a declared collection group/)
  })

  it('names the declared groups in the unresolved-reference error', () => {
    expect(() =>
      validateAdminConfigs([{ path: 'news', group: 'medai' }], [collection], groups)
    ).toThrow(/"media", "taxonomy"/)
  })

  it('rejects a group reference when no registry was declared at all', () => {
    expect(() => validateAdminConfigs([{ path: 'news', group: 'media' }], [collection])).toThrow(
      /was not declared/
    )
  })

  // Registry sanity must not be skipped by the `admins` early return.
  it('validates the registry even when there are no admin configs', () => {
    expect(() =>
      validateAdminConfigs(
        [],
        [collection],
        [
          { name: 'media', label: 'Media' },
          { name: 'media', label: 'Media Library' },
        ]
      )
    ).toThrow(/declared more than once/)
  })
})
