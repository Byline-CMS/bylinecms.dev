/* eslint-disable @typescript-eslint/naming-convention */
import type { ReactNode } from 'react'

/**
 * This file contains the types and prop-types for the Input and related form components.
 * The styling options live in `input-options.ts`, which is free of React types
 * so that the class helpers can use it.
 */

export { size, variant } from './input-options.js'
export type { Intent, Size, Variant } from './input-options.js'

export type ClassName = string
export type Children = ReactNode
