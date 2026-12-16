import type { ComponentContract } from '../@types/contract.js'

export const avatarContract = {
  name: 'Avatar',
  module: 'components/avatar/avatar.module.css',
  parts: {
    root: {
      description: 'The circle that holds the image or the initials. Base UI `Avatar.Root`.',
      plainClass: 'byline-avatar-root',
      moduleClass: 'avatar-root',
    },
    image: {
      description: 'The picture. Base UI `Avatar.Image`. Rendered only when there is a source.',
      plainClass: 'byline-avatar-image',
      moduleClass: 'avatar-image',
    },
    fallback: {
      description:
        'Shown when there is no image, or while it loads or if it fails. Base UI `Avatar.Fallback`.',
      plainClass: 'byline-avatar-fallback',
      moduleClass: 'avatar-fallback',
      themingVariables: ['--avatar-fallback-background'],
    },
    text: {
      description: 'The initials inside the fallback.',
      plainClass: 'byline-avatar-text',
      moduleClass: 'avatar-text',
    },
  },
} as const satisfies ComponentContract
