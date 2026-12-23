/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { describe, expect, it } from 'vitest'

import { validateCollections } from './validate-collections.js'
import type { Block, BlocksField, CollectionDefinition, Field } from '../@types/index.js'

const baseCollection: CollectionDefinition = {
  path: 'pages',
  labels: { singular: 'Page', plural: 'Pages' },
  fields: [{ name: 'title', label: 'Title', type: 'text' }],
}

describe('validateCollections', () => {
  it('accepts a collection with no reserved names and no useAsPath', () => {
    expect(() => validateCollections([baseCollection])).not.toThrow()
  })

  it('rejects a top-level field named "path"', () => {
    const collection: CollectionDefinition = {
      ...baseCollection,
      fields: [
        { name: 'title', label: 'Title', type: 'text' },
        { name: 'path', label: 'Path', type: 'text' },
      ],
    }
    expect(() => validateCollections([collection])).toThrow(/reserved system attribute/)
  })

  it('rejects a nested "path" field inside a group', () => {
    const collection: CollectionDefinition = {
      ...baseCollection,
      fields: [
        {
          name: 'meta',
          label: 'Meta',
          type: 'group',
          fields: [{ name: 'path', label: 'Path', type: 'text' }],
        },
      ],
    }
    expect(() => validateCollections([collection])).toThrow(/reserved system attribute/)
  })

  it('rejects a "path" field nested inside a block', () => {
    const collection: CollectionDefinition = {
      ...baseCollection,
      fields: [
        {
          name: 'content',
          label: 'Content',
          type: 'blocks',
          blocks: [
            {
              blockType: 'photoBlock',
              fields: [{ name: 'path', label: 'Path', type: 'text' }],
            },
          ],
        },
      ],
    }
    expect(() => validateCollections([collection])).toThrow(/reserved system attribute/)
  })

  it('accepts a valid useAsPath pointing at a text field', () => {
    expect(() => validateCollections([{ ...baseCollection, useAsPath: 'title' }])).not.toThrow()
  })

  it('rejects a useAsPath pointing at a missing field', () => {
    expect(() => validateCollections([{ ...baseCollection, useAsPath: 'nonexistent' }])).toThrow(
      /no top-level field with that name/
    )
  })

  it('rejects a useAsPath pointing at an unsupported field type', () => {
    const collection: CollectionDefinition = {
      ...baseCollection,
      fields: [
        { name: 'title', label: 'Title', type: 'text' },
        { name: 'photo', label: 'Photo', type: 'image' },
      ],
      useAsPath: 'photo',
    }
    expect(() => validateCollections([collection])).toThrow(/Supported source types/)
  })

  it('accepts useAsPath pointing at a datetime field', () => {
    const collection: CollectionDefinition = {
      ...baseCollection,
      fields: [
        { name: 'title', label: 'Title', type: 'text' },
        { name: 'publishedOn', label: 'Published On', type: 'datetime', mode: 'datetime' },
      ],
      useAsPath: 'publishedOn',
    }
    expect(() => validateCollections([collection])).not.toThrow()
  })

  it('accepts useAsPath pointing at a counter field', () => {
    const collection: CollectionDefinition = {
      ...baseCollection,
      fields: [
        { name: 'title', label: 'Title', type: 'text' },
        { name: 'serialNumber', label: 'Serial Number', type: 'counter', group: 'serials' },
      ],
      useAsPath: 'serialNumber',
    }
    expect(() => validateCollections([collection])).not.toThrow()
  })

  it('accepts useAsPath pointing at an integer field', () => {
    const collection: CollectionDefinition = {
      ...baseCollection,
      fields: [
        { name: 'title', label: 'Title', type: 'text' },
        { name: 'issue', label: 'Issue', type: 'integer' },
      ],
      useAsPath: 'issue',
    }
    expect(() => validateCollections([collection])).not.toThrow()
  })

  // useAsPath deliberately resolves against top-level fields only. A
  // nested source (inside a group, array, or block) isn't addressable
  // in the derivation cascade — path is a singular identity anchor, not
  // a per-item or per-locale derivation — so the validator rejects it
  // at startup rather than silently falling through to a UUID.
  it('rejects useAsPath pointing at a field nested inside a group', () => {
    const collection: CollectionDefinition = {
      ...baseCollection,
      fields: [
        { name: 'title', label: 'Title', type: 'text' },
        {
          name: 'meta',
          label: 'Meta',
          type: 'group',
          fields: [{ name: 'slugSource', label: 'Slug source', type: 'text' }],
        },
      ],
      useAsPath: 'slugSource',
    }
    expect(() => validateCollections([collection])).toThrow(/no top-level field with that name/)
  })

  it('rejects useAsPath pointing at a field nested inside an array', () => {
    const collection: CollectionDefinition = {
      ...baseCollection,
      fields: [
        { name: 'title', label: 'Title', type: 'text' },
        {
          name: 'variants',
          label: 'Variants',
          type: 'array',
          fields: [{ name: 'slugSource', label: 'Slug source', type: 'text' }],
        },
      ],
      useAsPath: 'slugSource',
    }
    expect(() => validateCollections([collection])).toThrow(/no top-level field with that name/)
  })

  it('rejects useAsPath pointing at a field nested inside a block', () => {
    const collection: CollectionDefinition = {
      ...baseCollection,
      fields: [
        { name: 'title', label: 'Title', type: 'text' },
        {
          name: 'content',
          label: 'Content',
          type: 'blocks',
          blocks: [
            {
              blockType: 'hero',
              fields: [{ name: 'slugSource', label: 'Slug source', type: 'text' }],
            },
          ],
        },
      ],
      useAsPath: 'slugSource',
    }
    expect(() => validateCollections([collection])).toThrow(/no top-level field with that name/)
  })

  it('rejects a top-level field named "availableLocales"', () => {
    const collection: CollectionDefinition = {
      ...baseCollection,
      fields: [
        { name: 'title', label: 'Title', type: 'text' },
        { name: 'availableLocales', label: 'Available Locales', type: 'text' },
      ],
    }
    expect(() => validateCollections([collection])).toThrow(/reserved system attribute/)
  })

  it('points the user at advertiseLocales when "availableLocales" is declared as a field', () => {
    const collection: CollectionDefinition = {
      ...baseCollection,
      fields: [
        { name: 'title', label: 'Title', type: 'text' },
        { name: 'availableLocales', label: 'Available Locales', type: 'text' },
      ],
    }
    expect(() => validateCollections([collection])).toThrow(/advertiseLocales: true/)
  })

  it('rejects a nested "availableLocales" field inside a group', () => {
    const collection: CollectionDefinition = {
      ...baseCollection,
      fields: [
        {
          name: 'meta',
          label: 'Meta',
          type: 'group',
          fields: [{ name: 'availableLocales', label: 'Available Locales', type: 'text' }],
        },
      ],
    }
    expect(() => validateCollections([collection])).toThrow(/reserved system attribute/)
  })

  it('accepts advertiseLocales: true when the collection has a localized field', () => {
    const collection: CollectionDefinition = {
      ...baseCollection,
      fields: [{ name: 'title', label: 'Title', type: 'text', localized: true }],
      advertiseLocales: true,
    }
    expect(() => validateCollections([collection])).not.toThrow()
  })

  it('accepts advertiseLocales: true with a nested localized field', () => {
    const collection: CollectionDefinition = {
      ...baseCollection,
      fields: [
        { name: 'title', label: 'Title', type: 'text' },
        {
          name: 'meta',
          label: 'Meta',
          type: 'group',
          fields: [{ name: 'summary', label: 'Summary', type: 'textArea', localized: true }],
        },
      ],
      advertiseLocales: true,
    }
    expect(() => validateCollections([collection])).not.toThrow()
  })

  it('rejects advertiseLocales: true when the collection has no localized fields', () => {
    const collection: CollectionDefinition = {
      ...baseCollection,
      fields: [{ name: 'title', label: 'Title', type: 'text' }],
      advertiseLocales: true,
    }
    expect(() => validateCollections([collection])).toThrow(/no localized fields/)
  })

  it('accepts advertiseLocales omitted regardless of localized fields', () => {
    expect(() => validateCollections([baseCollection])).not.toThrow()
  })

  it('accepts tree: true on its own', () => {
    const collection: CollectionDefinition = {
      ...baseCollection,
      useAsTitle: 'title',
      useAsPath: 'title',
      tree: true,
    }
    expect(() => validateCollections([collection])).not.toThrow()
  })

  it('rejects tree: true together with orderable: true', () => {
    const collection: CollectionDefinition = {
      ...baseCollection,
      tree: true,
      orderable: true,
    }
    expect(() => validateCollections([collection])).toThrow(/tree: true.*orderable: true|orderable/)
  })

  it('accepts orderable: true without tree', () => {
    const collection: CollectionDefinition = {
      ...baseCollection,
      orderable: true,
    }
    expect(() => validateCollections([collection])).not.toThrow()
  })

  // -------------------------------------------------------------------------
  // Virtual fields
  // -------------------------------------------------------------------------

  it('accepts an optional virtual field', () => {
    const collection: CollectionDefinition = {
      ...baseCollection,
      fields: [
        { name: 'title', label: 'Title', type: 'text' },
        {
          name: 'regenerate',
          label: 'Regenerate',
          type: 'checkbox',
          virtual: true,
          optional: true,
        },
      ],
    }
    expect(() => validateCollections([collection])).not.toThrow()
  })

  it('accepts a virtual field with a defaultValue', () => {
    const collection: CollectionDefinition = {
      ...baseCollection,
      fields: [
        { name: 'title', label: 'Title', type: 'text' },
        { name: 'page', label: 'Page', type: 'integer', virtual: true, defaultValue: 1 },
      ],
    }
    expect(() => validateCollections([collection])).not.toThrow()
  })

  it('rejects a required virtual field with no defaultValue', () => {
    const collection: CollectionDefinition = {
      ...baseCollection,
      fields: [
        { name: 'title', label: 'Title', type: 'text' },
        { name: 'regenerate', label: 'Regenerate', type: 'checkbox', virtual: true },
      ],
    }
    expect(() => validateCollections([collection])).toThrow(
      /virtual field "regenerate".*optional.*defaultValue/s
    )
  })

  it('rejects a required virtual field nested in an array group — error names the full path', () => {
    const collection: CollectionDefinition = {
      ...baseCollection,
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
                { name: 'generateThumbnail', label: 'Generate', type: 'checkbox', virtual: true },
              ],
            },
          ],
        },
      ],
    }
    expect(() => validateCollections([collection])).toThrow(/files\.filesGroup\.generateThumbnail/)
  })

  it('rejects a virtual counter field', () => {
    const collection: CollectionDefinition = {
      ...baseCollection,
      fields: [
        { name: 'title', label: 'Title', type: 'text' },
        {
          name: 'serial',
          label: 'Serial',
          type: 'counter',
          group: 'serials',
          virtual: true,
          optional: true,
        },
      ],
    }
    expect(() => validateCollections([collection])).toThrow(/virtual counter field/)
  })

  it('rejects a virtual upload-capable file field', () => {
    const collection: CollectionDefinition = {
      ...baseCollection,
      fields: [
        { name: 'title', label: 'Title', type: 'text' },
        {
          name: 'attachment',
          label: 'Attachment',
          type: 'file',
          virtual: true,
          optional: true,
          upload: { mimeTypes: ['application/pdf'] },
        },
      ],
    }
    expect(() => validateCollections([collection])).toThrow(/virtual upload field/)
  })

  it('rejects two different upload fields that share a name and names both paths', () => {
    const upload = { mimeTypes: ['application/pdf'] }
    const collection: CollectionDefinition = {
      ...baseCollection,
      fields: [
        { name: 'title', label: 'Title', type: 'text' },
        { name: 'file', label: 'File', type: 'file', optional: true, upload },
        {
          name: 'extras',
          label: 'Extras',
          type: 'group',
          fields: [{ name: 'file', label: 'File', type: 'file', optional: true, upload }],
        },
      ],
    }
    expect(() => validateCollections([collection])).toThrow(
      /more than one upload field named "file" \("file", "extras\.file"\)/
    )
  })

  it('accepts one upload field definition used in two places', () => {
    const shared: Field = {
      name: 'file',
      label: 'File',
      type: 'file',
      optional: true,
      upload: { mimeTypes: ['application/pdf'] },
    }
    const collection: CollectionDefinition = {
      ...baseCollection,
      fields: [
        { name: 'title', label: 'Title', type: 'text' },
        { name: 'first', label: 'First', type: 'group', fields: [shared] },
        { name: 'second', label: 'Second', type: 'group', fields: [shared] },
      ],
    }
    expect(() => validateCollections([collection])).not.toThrow()
  })

  it('accepts a virtual file field WITHOUT an upload block', () => {
    const collection: CollectionDefinition = {
      ...baseCollection,
      fields: [
        { name: 'title', label: 'Title', type: 'text' },
        { name: 'scratchFile', label: 'Scratch', type: 'file', virtual: true, optional: true },
      ],
    }
    expect(() => validateCollections([collection])).not.toThrow()
  })

  it('rejects useAsTitle pointing at a virtual field', () => {
    const collection: CollectionDefinition = {
      ...baseCollection,
      useAsTitle: 'ephemeral',
      fields: [
        { name: 'title', label: 'Title', type: 'text' },
        { name: 'ephemeral', label: 'Ephemeral', type: 'text', virtual: true, optional: true },
      ],
    }
    expect(() => validateCollections([collection])).toThrow(/useAsTitle.*virtual/s)
  })

  it('rejects useAsPath pointing at a virtual field', () => {
    const collection: CollectionDefinition = {
      ...baseCollection,
      useAsPath: 'ephemeral',
      fields: [
        { name: 'title', label: 'Title', type: 'text' },
        { name: 'ephemeral', label: 'Ephemeral', type: 'text', virtual: true, optional: true },
      ],
    }
    expect(() => validateCollections([collection])).toThrow(/useAsPath.*virtual/s)
  })

  it('rejects a search body entry referencing a virtual field', () => {
    const collection: CollectionDefinition = {
      ...baseCollection,
      search: { body: ['title', 'ephemeral'] },
      fields: [
        { name: 'title', label: 'Title', type: 'text' },
        { name: 'ephemeral', label: 'Ephemeral', type: 'text', virtual: true, optional: true },
      ],
    }
    expect(() => validateCollections([collection])).toThrow(/search/)
  })

  it('accepts a virtual field that search does not reference', () => {
    const collection: CollectionDefinition = {
      ...baseCollection,
      search: { body: ['title'] },
      fields: [
        { name: 'title', label: 'Title', type: 'text' },
        { name: 'ephemeral', label: 'Ephemeral', type: 'text', virtual: true, optional: true },
      ],
    }
    expect(() => validateCollections([collection])).not.toThrow()
  })

  it('accepts listSearch naming text-store fields', () => {
    const collection: CollectionDefinition = {
      ...baseCollection,
      listSearch: ['title', 'summary', 'kind'],
      fields: [
        { name: 'title', label: 'Title', type: 'text' },
        { name: 'summary', label: 'Summary', type: 'textArea' },
        {
          name: 'kind',
          label: 'Kind',
          type: 'select',
          options: [{ label: 'A', value: 'a' }],
        },
      ],
    }
    expect(() => validateCollections([collection])).not.toThrow()
  })

  it('rejects a listSearch entry referencing a missing field', () => {
    expect(() => validateCollections([{ ...baseCollection, listSearch: ['nonexistent'] }])).toThrow(
      /listSearch.*no top-level field/s
    )
  })

  it('rejects a listSearch entry referencing a non-text-store field', () => {
    const collection: CollectionDefinition = {
      ...baseCollection,
      listSearch: ['count'],
      fields: [
        { name: 'title', label: 'Title', type: 'text' },
        { name: 'count', label: 'Count', type: 'integer' },
      ],
    }
    expect(() => validateCollections([collection])).toThrow(/text-store fields only/)
  })

  it('rejects a listSearch entry referencing a virtual field', () => {
    const collection: CollectionDefinition = {
      ...baseCollection,
      listSearch: ['ephemeral'],
      fields: [
        { name: 'title', label: 'Title', type: 'text' },
        { name: 'ephemeral', label: 'Ephemeral', type: 'text', virtual: true, optional: true },
      ],
    }
    expect(() => validateCollections([collection])).toThrow(/listSearch.*virtual/s)
  })

  // upload.location — declarative storage-key scope shape.
  const withLocation = (location: string): CollectionDefinition => ({
    ...baseCollection,
    fields: [
      { name: 'title', label: 'Title', type: 'text' },
      { name: 'cover', label: 'Cover', type: 'image', optional: true, upload: { location } },
    ],
  })

  it('accepts a single-segment upload.location', () => {
    expect(() => validateCollections([withLocation('covers')])).not.toThrow()
  })

  it('accepts a nested upload.location', () => {
    expect(() => validateCollections([withLocation('publications/covers')])).not.toThrow()
  })

  it('rejects an empty upload.location', () => {
    expect(() => validateCollections([withLocation('')])).toThrow(/non-empty string/)
  })

  it('rejects a leading slash in upload.location', () => {
    expect(() => validateCollections([withLocation('/covers')])).toThrow(
      /must not start or end with a slash/
    )
  })

  it('rejects a trailing slash in upload.location', () => {
    expect(() => validateCollections([withLocation('covers/')])).toThrow(
      /must not start or end with a slash/
    )
  })

  it('rejects duplicate slashes in upload.location', () => {
    expect(() => validateCollections([withLocation('a//b')])).toThrow(
      /must not contain duplicate slashes/
    )
  })

  it('rejects dot segments in upload.location', () => {
    expect(() => validateCollections([withLocation('a/../b')])).toThrow(
      /must not contain `\.` or `\.\.` segments/
    )
  })

  it('rejects unsupported characters in upload.location', () => {
    expect(() => validateCollections([withLocation('news attachments')])).toThrow(
      /unsupported characters/
    )
  })

  it('validates upload.location on fields nested inside blocks', () => {
    const collection: CollectionDefinition = {
      ...baseCollection,
      fields: [
        { name: 'title', label: 'Title', type: 'text' },
        {
          name: 'content',
          label: 'Content',
          type: 'blocks',
          blocks: [
            {
              blockType: 'attachmentsBlock',
              fields: [
                {
                  name: 'file',
                  label: 'File',
                  type: 'file',
                  optional: true,
                  upload: { location: 'bad//path' },
                },
              ],
            },
          ],
        },
      ],
    }
    // The path names the block type, so the message identifies which block's
    // `file` declaration is at fault rather than just `content.file`.
    expect(() => validateCollections([collection])).toThrow(
      /content\.attachmentsBlock\.file.*must not contain duplicate slashes/s
    )
  })
})

// ---------------------------------------------------------------------------
// search config field resolution
//
// `buildSearchDocument` resolves each name among the collection's top-level
// fields and silently skips what it cannot resolve, so an unrecognised name
// used to produce a collection that indexed less than its author intended,
// with no signal at boot or at index time.
// ---------------------------------------------------------------------------

describe('validateCollections — search config fields', () => {
  const searchable = (search: Record<string, unknown>): CollectionDefinition =>
    ({
      ...baseCollection,
      search,
      fields: [
        { name: 'title', label: 'Title', type: 'text' },
        { name: 'summary', label: 'Summary', type: 'text' },
        { name: 'featured', label: 'Featured', type: 'checkbox' },
        { name: 'topics', label: 'Topics', type: 'relation', targetCollection: 'topics' },
        { name: 'format', label: 'Format', type: 'select', options: [] },
        {
          name: 'files',
          label: 'Files',
          type: 'array',
          fields: [
            {
              name: 'filesGroup',
              type: 'group',
              fields: [{ name: 'caption', label: 'Caption', type: 'text' }],
            },
          ],
        },
      ],
    }) as CollectionDefinition

  it('accepts top-level names, including a container in body', () => {
    expect(() =>
      validateCollections([
        searchable({
          body: [{ field: 'title', boost: 2 }, 'summary', 'files'],
          facets: ['topics'],
          filters: ['featured'],
        }),
      ])
    ).not.toThrow()
  })

  it('rejects a body name that does not exist', () => {
    expect(() => validateCollections([searchable({ body: ['titel'] })])).toThrow(
      /no top-level field with that name exists/
    )
  })

  it('rejects a dotted path and explains what to name instead', () => {
    // Accepting it would be worse than rejecting: the indexer would resolve
    // nothing and silently index an empty body.
    expect(() => validateCollections([searchable({ body: ['files.filesGroup.caption'] })])).toThrow(
      /top-level fields only.*name the top-level container/s
    )
  })

  it('rejects a facet that is not a relation', () => {
    expect(() => validateCollections([searchable({ facets: ['format'] })])).toThrow(
      /Facets are controlled-vocabulary references/
    )
  })

  it('rejects a filter naming a container field', () => {
    expect(() => validateCollections([searchable({ filters: ['files'] })])).toThrow(
      /Filters project a single scalar value/
    )
  })

  it('checks facets and filters too, not only body', () => {
    expect(() => validateCollections([searchable({ facets: ['nope'] })])).toThrow(
      /no top-level field with that name exists/
    )
    expect(() => validateCollections([searchable({ filters: ['nope'] })])).toThrow(
      /no top-level field with that name exists/
    )
  })
})

describe('validateCollections — singletons', () => {
  const singleton = (extra: Record<string, unknown>) =>
    ({
      path: 'site-settings',
      label: 'Site settings',
      singleton: true,
      fields: [{ name: 'name', label: 'Site name', type: 'text' }],
      ...extra,
    }) as any

  it('rejects orderable on a singleton', () => {
    expect(() => validateCollections([singleton({ orderable: true })])).toThrow(/orderable/)
  })

  it('rejects tree on a singleton', () => {
    expect(() => validateCollections([singleton({ tree: true })])).toThrow(/tree/)
  })

  it('rejects useAsPath on a singleton', () => {
    expect(() => validateCollections([singleton({ useAsPath: 'name' })])).toThrow(/useAsPath/)
  })

  it('rejects search configuration on a singleton', () => {
    expect(() => validateCollections([singleton({ search: { body: ['name'] } })])).toThrow(/search/)
  })

  it('rejects advertiseLocales on a singleton', () => {
    expect(() => validateCollections([singleton({ advertiseLocales: true })])).toThrow(
      /advertiseLocales/
    )
  })

  it('accepts a well-formed singleton', () => {
    expect(() => validateCollections([singleton({})])).not.toThrow()
  })

  it('rejects a relation whose target is a singleton', () => {
    const singletonTarget = singleton({})
    const referrer = {
      path: 'news',
      labels: { singular: 'Article', plural: 'News' },
      fields: [
        {
          name: 'settings',
          label: 'Settings',
          type: 'relation',
          targetCollection: 'site-settings',
        },
      ],
    } as any
    expect(() => validateCollections([singletonTarget, referrer])).toThrow(/singleton/i)
  })

  it('rejects labels on a singleton at runtime', () => {
    expect(() =>
      validateCollections([singleton({ labels: { singular: 'S', plural: 'P' } })])
    ).toThrow(/labels|label/i)
  })

  it('accepts the singleton hook family', () => {
    expect(() =>
      validateCollections([
        singleton({
          hooks: { beforeRead: () => false },
        }),
      ])
    ).not.toThrow()
  })

  it('still applies field-level validation to a singleton', () => {
    expect(() =>
      validateCollections([
        singleton({
          fields: [
            {
              name: 'heroImage',
              label: 'Hero image',
              type: 'image',
              upload: { location: '/leading-slash-is-invalid' },
            },
          ],
        }),
      ])
    ).toThrow(/location/)
  })

  it('rejects a singleton whose path collides with a collection', () => {
    const collection = {
      path: 'site-settings',
      labels: { singular: 'Setting', plural: 'Settings' },
      fields: [{ name: 'title', label: 'Title', type: 'text' }],
    } as any
    expect(() => validateCollections([collection, singleton({})])).toThrow(/site-settings/)
  })
})

describe('validateCollections — blocks field defaults', () => {
  const news: Block = {
    blockType: 'news',
    fields: [{ name: 'heading', label: 'Heading', type: 'text', optional: true }],
  }
  const stories: Block = {
    blockType: 'stories',
    fields: [{ name: 'heading', label: 'Heading', type: 'text', optional: true }],
  }

  function withSidebarDefault(defaultValue: BlocksField['defaultValue']): CollectionDefinition {
    return {
      path: 'news',
      labels: { singular: 'News', plural: 'News' },
      fields: [
        { name: 'title', label: 'Title', type: 'text' },
        {
          name: 'sidebar',
          label: 'Sidebar',
          type: 'blocks',
          optional: true,
          blocks: [news, stories],
          defaultValue,
        },
      ],
    }
  }

  it('rejects a static blocks default naming a block the field does not allow', () => {
    expect(() => validateCollections([withSidebarDefault([{ _type: 'gallery' }])])).toThrow(
      'Collection "news" blocks field "sidebar": default item 1 names block type "gallery", which is not in the field\'s blocks list.'
    )
  })

  it('rejects a static blocks default that is not an array', () => {
    expect(() => validateCollections([withSidebarDefault('news' as never)])).toThrow(
      'Collection "news" blocks field "sidebar": default must be an array of blocks.'
    )
  })

  it('rejects a misspelt field in an explicit default item', () => {
    expect(() =>
      validateCollections([withSidebarDefault([{ _type: 'news', headng: 'x' }])])
    ).toThrow('sets "headng", which block "news" does not declare.')
  })

  it('rejects an invalid default on a blocks field nested inside a block', () => {
    const outer: Block = {
      blockType: 'outer',
      fields: [
        {
          name: 'inner',
          label: 'Inner',
          type: 'blocks',
          optional: true,
          blocks: [stories],
          defaultValue: [{ _type: 'gallery' }],
        },
      ],
    }
    const collection: CollectionDefinition = {
      path: 'news',
      labels: { singular: 'News', plural: 'News' },
      fields: [
        { name: 'title', label: 'Title', type: 'text' },
        { name: 'content', label: 'Content', type: 'blocks', optional: true, blocks: [outer] },
      ],
    }
    expect(() => validateCollections([collection])).toThrow(
      /Collection "news" blocks field "content\S*outer\S*inner": default item 1 names block type "gallery", which is not in the field's blocks list\./
    )
  })

  it('accepts definitions, explicit items and function defaults', () => {
    expect(() =>
      validateCollections([withSidebarDefault([stories, { _type: 'news' }])])
    ).not.toThrow()
    expect(() => validateCollections([withSidebarDefault(() => [stories])])).not.toThrow()
  })
})

describe('validateCollections — reserved block field names', () => {
  const collectionWith = (blockFields: Block['fields']): CollectionDefinition => ({
    path: 'pages',
    labels: { singular: 'Page', plural: 'Pages' },
    fields: [
      { name: 'title', label: 'Title', type: 'text' },
      {
        name: 'content',
        label: 'Content',
        type: 'blocks',
        optional: true,
        blocks: [{ blockType: 'card', fields: blockFields }],
      },
    ],
  })

  it('rejects a field named _label declared directly on a block', () => {
    expect(() =>
      validateCollections([
        collectionWith([{ name: '_label', label: 'Label', type: 'text', optional: true }]),
      ])
    ).toThrow(
      'Collection "pages" block "card" (in "content") declares a field named "_label". That name is reserved for the editor\'s block label. Rename the field; see the upgrade note in the blocks guide for how to keep existing content.'
    )
  })

  it('accepts _label inside a group or an array within a block, and at collection level', () => {
    const nested = collectionWith([
      {
        name: 'meta',
        label: 'Meta',
        type: 'group',
        optional: true,
        fields: [{ name: '_label', label: 'Label', type: 'text', optional: true }],
      },
      {
        name: 'rows',
        label: 'Rows',
        type: 'array',
        optional: true,
        fields: [{ name: '_label', label: 'Label', type: 'text', optional: true }],
      },
    ])
    expect(() => validateCollections([nested])).not.toThrow()

    const topLevel = collectionWith([{ name: 'text', label: 'Text', type: 'text' }])
    topLevel.fields = [
      ...topLevel.fields,
      { name: '_label', label: 'Label', type: 'text', optional: true },
    ]
    expect(() => validateCollections([topLevel])).not.toThrow()
  })
})
