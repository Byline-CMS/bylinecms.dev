import * as z from 'zod'

import { REQUIRED_WORKFLOW_STATUSES } from '../../@types/index.js'
import { getCollectionDefinition } from '../../config/config.js'
import { CONTENT_HASH_PATTERN, STORAGE_VALIDATOR_LIMITS } from '../../storage/content-hash.js'
import { isContainedStoragePath } from '../../storage/storage-path.js'
import type {
  CodeField,
  CollectionDefinition,
  DateTimeField,
  Field,
  TextAreaField,
  TextField,
  ValidationRule,
} from '../../@types/index.js'

// Helper function to apply custom validation rules
// A stored file's location is handed back to the storage provider on later
// reads, so it must stay inside the provider's root.
const storagePathSchema = z
  .string()
  .refine(isContainedStoragePath, { message: 'Storage path must not leave the storage root' })

const applyValidationRules = (schema: z.ZodType, rules: ValidationRule[]): z.ZodType => {
  return rules.reduce((acc, rule) => {
    switch (rule.type) {
      case 'min':
        return (acc as z.ZodString).min(rule.value, rule.message)
      case 'max':
        return (acc as z.ZodString).max(rule.value, rule.message)
      case 'email':
        return (acc as z.ZodString).email(rule.message || 'Invalid email address')
      case 'url':
        return (acc as z.ZodString).url(rule.message || 'Invalid URL')
      case 'pattern':
        return (acc as z.ZodString).regex(new RegExp(rule.value), rule.message)
      case 'custom':
        return acc.refine(rule.value, { message: rule.message })
      default:
        return acc
    }
  }, schema)
}

// Helper function to apply text field validation
const applyTextValidation = (
  schema: z.ZodString,
  field: TextField | TextAreaField | CodeField
): z.ZodString => {
  let validatedSchema = schema

  if (field.validation?.minLength != null) {
    validatedSchema = validatedSchema.min(field.validation.minLength)
  }

  if (field.validation?.maxLength != null) {
    validatedSchema = validatedSchema.max(field.validation.maxLength)
  }

  if (field.validation && 'pattern' in field.validation && field.validation.pattern) {
    validatedSchema = validatedSchema.regex(new RegExp(field.validation.pattern))
  }

  return validatedSchema
}

// Helper function to apply datetime validation
const _applyDateTimeValidation = (schema: z.ZodType, _field: DateTimeField): z.ZodType => {
  // TODO: Implement specific datetime validation if needed
  const validatedSchema = schema
  return validatedSchema
}

// Convert a single field to a Zod schema.
// When strict=true (write operations: create/update), field.optional is
// respected (required fields are actually required).
// When strict=false (read operations: list/get/history), all fields are
// nullable+optional regardless — this means adding a required field to an
// existing collection never breaks reads of older documents that were
// stored before the field existed.
export const fieldToZodSchema = (field: Field, strict = true): z.ZodType => {
  let schema: z.ZodType

  switch (field.type) {
    case 'array': {
      // Homogeneous item objects built by recursing into the array's child
      // fields — the item shape mirrors `createFieldsSchema` one level down,
      // so requiredness and per-type validation apply inside items exactly
      // as they do at the top level (threading `strict` keeps reads lenient
      // for schema-evolved documents). `_id` is the synthetic item identity
      // (assigned client-side on add, persisted via store_meta) — always
      // accepted, never required. `.passthrough()` tolerates auxiliary keys
      // (e.g. legacy seed-data `id` aliases) instead of stripping them.
      const itemShape: Record<string, z.ZodType<any>> = {
        _id: z.string().optional(),
      }
      for (const child of field.fields ?? []) {
        itemShape[child.name] = fieldToZodSchema(child, strict)
      }
      let arraySchema = z.array(z.object(itemShape).passthrough())
      if (field.validation?.minLength != null) {
        arraySchema = arraySchema.min(field.validation.minLength)
      }
      if (field.validation?.maxLength != null) {
        arraySchema = arraySchema.max(field.validation.maxLength)
      }
      schema = arraySchema
      break
    }

    case 'textArea':
    case 'code':
    case 'text': {
      let textSchema = z.string()
      textSchema = applyTextValidation(textSchema, field)

      if (field.validation?.rules) {
        textSchema = applyValidationRules(textSchema, field.validation.rules) as z.ZodString
      }

      schema = textSchema
      break
    }

    case 'boolean':
    case 'checkbox':
      schema = z.boolean()
      break

    case 'select':
      if (field.options && field.options.length > 0) {
        const values = field.options.map((opt) => opt.value) as [string, ...string[]]
        schema = z.enum(values)
      } else {
        schema = z.string()
      }
      break

    case 'time':
      schema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/)
      break

    case 'date':
    case 'datetime': {
      const dateSchema = z.preprocess(
        (val) => (val === '' || val == null ? null : val),
        z.coerce.date().refine((val) => val.toString() !== 'Invalid Date', {
          message: 'Invalid date',
        })
      )
      // TODO: Implement specific datetime validation if needed
      // dateSchema = applyDateTimeValidation(dateTimeSchema, field)
      schema = dateSchema
      break
    }

    case 'json':
      schema = z.json()
      break

    case 'object':
      schema = z.record(z.string(), z.json())
      break

    case 'richText': {
      const richTextSchema = z.any()
      // TODO: Implement rich text validation if needed
      // if (field.validation?.minLength || field.validation?.maxLength) {
      //   // Convert to string for validation if needed
      //   richTextSchema = z.string()
      //   if (field.validation.minLength) {
      //     richTextSchema = (richTextSchema as z.ZodString).min(field.validation.minLength)
      //   }
      //   if (field.validation.maxLength) {
      //     richTextSchema = (richTextSchema as z.ZodString).max(field.validation.maxLength)
      //   }
      // }

      schema = richTextSchema
      break
    }

    case 'integer':
    case 'float': {
      let numeric = field.type === 'integer' ? z.number().int() : z.number()
      if (field.validation?.min != null) numeric = numeric.min(field.validation.min)
      if (field.validation?.max != null) numeric = numeric.max(field.validation.max)
      schema = numeric
      break
    }

    case 'counter':
      // Counter values are allocator-assigned; the wrapping below forces
      // the schema to allow undefined regardless of `field.optional`.
      schema = z.number().int()
      break

    case 'decimal':
      // Postgres numeric values are restored as strings to preserve precision.
      schema = z.string()
      break

    case 'image':
    case 'file': {
      // StoredFileValue — the object written by the upload endpoint and
      // stored in the typed store_* tables. Use .passthrough() so schema
      // evolution (new fields) doesn't break existing documents.
      schema = z
        .object({
          fileId: z.string(),
          filename: z.string(),
          originalFilename: z.string(),
          mimeType: z.string(),
          fileSize: z.number(),
          storageProvider: z.string(),
          storagePath: storagePathSchema,
          storageUrl: z.string().nullable().optional(),
          // Content identity: absent when unknown, never an empty string.
          fileHash: z.string().regex(CONTENT_HASH_PATTERN).nullable().optional(),
          storageValidator: z
            .object({
              kind: z.string().min(1).max(STORAGE_VALIDATOR_LIMITS.kind),
              value: z.string().min(1).max(STORAGE_VALIDATOR_LIMITS.value),
            })
            .nullable()
            .optional(),
          imageWidth: z.number().nullable().optional(),
          imageHeight: z.number().nullable().optional(),
          imageFormat: z.string().nullable().optional(),
          processingStatus: z.enum(['pending', 'processing', 'complete', 'failed']),
          thumbnailGenerated: z.boolean().optional(),
          // Only the stored location is constrained here; the rest of a
          // variant passes through as before.
          variants: z
            .array(z.object({ storagePath: storagePathSchema }).passthrough())
            .nullable()
            .optional(),
        })
        .passthrough()
      break
    }

    case 'blocks': {
      const variants = field.blocks.map((block) =>
        z
          .object({
            ...createFieldsSchema(block.fields, strict).shape,
            _id: z.string().optional(),
            _type: z.literal(block.blockType),
            _label: z.string().optional(),
          })
          .passthrough()
      )
      schema = strict ? z.array(variants.length ? z.union(variants) : z.never()) : z.any().array()
      break
    }

    case 'group':
      schema = strict ? createFieldsSchema(field.fields, true) : z.any()
      break

    case 'relation': {
      // Relation values are `RelatedDocumentValue` objects:
      //   { targetDocumentId, targetCollectionId,
      //     relationshipType?, cascadeDelete? }
      // Values come from the picker (UUIDs) or from DB reads (also UUIDs),
      // but tests may use shorter strings — keep the schema shape-strict
      // without enforcing UUID format so synthetic fixtures still validate.
      //
      // Populated responses (depth > 0) skip this schema in the route layer
      // because the tree then contains nested documents, not bare refs.
      const relationValue = z.object({
        targetDocumentId: z.string(),
        targetCollectionId: z.string(),
        relationshipType: z.string().optional(),
        cascadeDelete: z.boolean().optional(),
      })
      if (field.hasMany) {
        // Ordered list of relation values; `minItems` / `maxItems` bound it.
        let arr = z.array(relationValue)
        if (typeof field.minItems === 'number') arr = arr.min(field.minItems)
        if (typeof field.maxItems === 'number') arr = arr.max(field.maxItems)
        schema = arr
      } else {
        // Storage omits cleared values; it never restores a relation as null.
        schema = relationValue
      }
      break
    }

    default:
      schema = z.string()
  }

  // Counter fields are implicitly populated by the lifecycle layer (see
  // assignCounterValues in document-lifecycle), so callers must be able to
  // omit them on create. Treat them as always-optional in input schemas.
  const implicitlySet = field.type === 'counter'

  // In strict mode respect field.optional; in lenient mode always allow null/undefined so reads
  // never fail on schema-evolved documents.
  return strict && !field.optional && !implicitlySet ? schema : schema.nullable().optional()
}

// Create the base schema that all collections share.
// When a collection defines a workflow, status is constrained to its status names;
// otherwise it falls back to the required statuses (draft, published, archived).

export const createBaseSchema = (collection?: CollectionDefinition) => {
  const statuses =
    collection?.workflow?.statuses?.map((s) => s.name) ??
    ([...REQUIRED_WORKFLOW_STATUSES] as string[])
  // z.enum requires a non-empty tuple [string, ...string[]]
  const statusEnum = z.enum([statuses[0], ...statuses.slice(1)] as [string, ...string[]])

  return z.object({
    id: z.uuid(),
    versionId: z.uuid().optional(),
    path: z.string().optional(),
    // The document's content source-locale anchor (see docs/08-internationalization/index.md).
    // Carried through list/get responses so the admin can badge it; Zod would
    // otherwise strip it as an undeclared key.
    sourceLocale: z.string().optional(),
    status: statusEnum,
    hasPublishedVersion: z.boolean().optional(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
    // Version audit metadata — acting user + action (see docs/07-auth-and-security/02-auditability.md — Workstream 1).
    // Declared so list/get/history responses carry them through the
    // server-fn parse; Zod would otherwise strip them as undeclared keys.
    createdBy: z.uuid().optional(),
    eventType: z.string().optional(),
  })
}

// Create field schemas for a collection.
// strict=true  → required fields are non-nullable (write / validation use)
// strict=false → all fields are nullable+optional (read / serialisation use)
export const createFieldsSchema = (fields: readonly Field[], strict = true) => {
  // Use ZodType<any> so the inferred object output is { [x: string]: any }
  // rather than { [x: string]: unknown } (Zod v4 defaults ZodType to <unknown>).
  // This keeps the schema assignable through TanStack Start's serialisation boundary.
  const fieldsSchemaShape: Record<string, z.ZodType<any>> = {}

  for (const field of fields) {
    fieldsSchemaShape[field.name] = fieldToZodSchema(field, strict)
  }

  return z.object(fieldsSchemaShape)
}

// Create pagination/list metadata schema
export const createListMetaSchema = () =>
  z.object({
    page: z.number().int().positive(),
    pageSize: z.number().int().positive(),
    total: z.number().int().nonnegative(),
    totalPages: z.number().int().nonnegative(),
    order: z.string().optional(),
    desc: z.boolean().optional(),
  })

// Create collection metadata schema
export const createCollectionMetaSchema = (collection: CollectionDefinition) =>
  z.object({
    id: z.string(),
    labels: z.object({
      singular: z.string(),
      plural: z.string(),
    }),
    path: z.literal(collection.path),
  })

// Helper function to get collection definition before calling createCollectionSchemas
export const createCollectionSchemasForPath = (path: string) => {
  const collectionDefinition = getCollectionDefinition(path)
  if (collectionDefinition == null) {
    throw new Error(`Collection not found for path: ${path}`)
  }
  return createCollectionSchemas(collectionDefinition)
}

// Main function to create all schemas for a collection
export const createCollectionSchemas = (collection: CollectionDefinition) => {
  const baseSchema = createBaseSchema(collection)

  // Strict (write) — required fields are enforced.
  const fieldsSchema = createFieldsSchema(collection.fields, true)

  // Lenient (read) — all fields are nullable+optional so that older
  // documents missing a newly-added required field never cause a parse
  // error in list / get / history responses.
  const fieldsSchemaLenient = createFieldsSchema(collection.fields, false)

  const fullSchema = z.object({
    ...baseSchema.shape,
    fields: fieldsSchema,
  })

  const fullSchemaLenient = z.object({
    ...baseSchema.shape,
    fields: fieldsSchemaLenient,
  })

  return {
    base: baseSchema,
    fields: fieldsSchema,
    full: fullSchema,
    list: z.object({
      docs: z.array(fullSchemaLenient),
      meta: createListMetaSchema(),
      included: z.object({
        collection: createCollectionMetaSchema(collection),
      }),
    }),
    history: z.object({
      docs: z.array(fullSchemaLenient),
      meta: createListMetaSchema(),
    }),
    create: fieldsSchema,
    get: fullSchemaLenient,
    update: fieldsSchema.partial(),
  }
}

// Aliases for consistency
export const createTypedCollectionSchemas = createCollectionSchemas
export const createTypedCollectionSchemasForPath = createCollectionSchemasForPath
