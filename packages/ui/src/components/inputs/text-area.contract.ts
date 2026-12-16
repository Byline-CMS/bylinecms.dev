import type { ComponentContract } from '../@types/contract.js'

export const textAreaContract = {
  name: 'TextArea',
  module: 'components/inputs/text-area.module.css',
  parts: {
    root: {
      description:
        'A `<textarea>`. It is an Input with a few adjustments, so it carries the Input classes for the same variant and intent beside its own: `byline-input byline-input-filled byline-input-primary byline-text-area byline-text-area-filled`. The fill, border and intent colours come from the Input classes. The helper loads both stylesheets.',
      composes: [{ component: 'Input', part: 'root' }],
      plainClass: 'byline-text-area',
      moduleClass: 'text-area',
      modifiers: {
        variant: {
          outlined: 'byline-text-area-outlined',
          filled: 'byline-text-area-filled',
          underlined: 'byline-text-area-underlined',
        },
      },
    },
  },
} as const satisfies ComponentContract
