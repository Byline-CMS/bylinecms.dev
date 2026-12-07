import type { JsonObject, JsonValue, RelatedDocumentValue, StoredFileValue } from '@byline/core'

export type MediaBlockData = {
  _id: string
  _type: 'media'
  _label?: string | undefined
  caption?: string | undefined
  image: StoredFileValue
}

export type MediaBlockDataAllLocales = {
  _id: string
  _type: 'media'
  _label?: string | undefined
  caption?: { [locale: string]: string } | undefined
  image: StoredFileValue
}

export type QuoteBlockData = {
  _id: string
  _type: "quote'block"
  _label?: string | undefined
  quotation: string
  "tone'choice"?: 'calm' | "author's" | undefined
  snippet?: string | undefined
}

export type QuoteBlockDataAllLocales = {
  _id: string
  _type: "quote'block"
  _label?: string | undefined
  quotation: { [locale: string]: string }
  "tone'choice"?: 'calm' | "author's" | undefined
  snippet?: string | undefined
}

export type AllFieldsFields = {
  integer: number
  float: number
  counter: number
  decimal: string
  date: Date
  datetime: Date
  time: string
  text: string
  localizedText: string
  textArea: string
  code: string
  boolean: boolean
  checkbox: boolean
  select: 'first' | "second's"
  json: JsonValue
  localizedJson: JsonValue
  object: JsonObject
  richText: JsonValue
  file: StoredFileValue
  image: StoredFileValue
  relation: RelatedDocumentValue
  relations: RelatedDocumentValue[]
  optionalText?: string | undefined
  group: {
    title: string
    enabled?: boolean | undefined
  }
  array: Array<{
    _id: string
    label: string
    score?: number | undefined
  }>
  "content's": Array<QuoteBlockData | MediaBlockData>
}

export type AllFieldsFieldsAllLocales = {
  integer: number
  float: number
  counter: number
  decimal: string
  date: Date
  datetime: Date
  time: string
  text: string
  localizedText: { [locale: string]: string }
  textArea: string
  code: string
  boolean: boolean
  checkbox: boolean
  select: 'first' | "second's"
  json: JsonValue
  localizedJson: { [locale: string]: JsonValue }
  object: JsonObject
  richText: JsonValue
  file: StoredFileValue
  image: StoredFileValue
  relation: RelatedDocumentValue
  relations: RelatedDocumentValue[]
  optionalText?: string | undefined
  group: {
    title: { [locale: string]: string }
    enabled?: boolean | undefined
  }
  array: Array<{
    _id: string
    label: { [locale: string]: string }
    score?: number | undefined
  }>
  "content's": Array<QuoteBlockDataAllLocales | MediaBlockDataAllLocales>
}

export type MinimalFields = {
  title: string
}

export type MinimalFieldsAllLocales = {
  title: string
}

export type CollectionFieldsByPath = {
  'all-fields': AllFieldsFields
  minimal: MinimalFields
}

export type CollectionFieldsAllLocalesByPath = {
  'all-fields': AllFieldsFieldsAllLocales
  minimal: MinimalFieldsAllLocales
}

export type CollectionPath = keyof CollectionFieldsByPath

export type SingletonFieldsByPath = Record<never, never>

export type SingletonFieldsAllLocalesByPath = Record<never, never>

export type SingletonPath = keyof SingletonFieldsByPath
