import type { ComponentContract } from '../../components/@types/contract.js'

export const timelineContract = {
  name: 'Timeline',
  module: 'widgets/timeline/timeline.module.css',
  parts: {
    wrapper: {
      description: 'The outer box of a timeline.',
      plainClass: 'byline-timeline',
      moduleClass: 'timeline',
    },
    root: {
      description: 'The list of events: an `<ol>` with the line down its side.',
      plainClass: 'byline-timeline-root',
      moduleClass: 'timeline-root',
    },
    item: {
      description: 'One event: an `<li>`.',
      plainClass: 'byline-timeline-item',
      moduleClass: 'timeline-item',
    },
    icon: {
      description: 'The marker of an event, on the line.',
      plainClass: 'byline-timeline-icon',
      moduleClass: 'timeline-icon',
    },
    heading: {
      description: 'The title of an event.',
      plainClass: 'byline-timeline-heading',
      moduleClass: 'timeline-heading',
    },
    date: {
      description: 'The date of an event: a `<time>`.',
      plainClass: 'byline-timeline-date',
      moduleClass: 'timeline-date',
    },
    content: {
      description: 'The description of an event.',
      plainClass: 'byline-timeline-content',
      moduleClass: 'timeline-content',
    },
  },
} as const satisfies ComponentContract
