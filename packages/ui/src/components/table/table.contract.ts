import type { ComponentContract } from '../@types/contract.js'

export const tableContract = {
  name: 'Table',
  module: 'components/table/table.module.css',
  parts: {
    container: {
      description: 'The rounded box around the table, which clips it.',
      plainClass: 'byline-table-container',
      moduleClass: 'table-container',
    },
    scroller: {
      description: 'Scrolls the table sideways when it is wider than the container.',
      plainClass: 'byline-table-scroller',
      moduleClass: 'table-scroller',
    },
    root: {
      description: 'The `<table>`.',
      plainClass: 'byline-table',
      moduleClass: 'table',
    },
    body: {
      description: 'The `<tbody>`. A hook only: no styles of its own.',
      plainClass: 'byline-table-body',
    },
    header: {
      description: 'The `<thead>`.',
      plainClass: 'byline-table-header',
      moduleClass: 'table-header',
    },
    row: {
      description: 'A table row: a `<tr>`.',
      plainClass: 'byline-table-row',
      moduleClass: 'table-row',
    },
    headingCell: {
      description: 'A heading cell: a `<th>`.',
      plainClass: 'byline-table-heading-cell',
      moduleClass: 'table-heading-cell',
    },
    cell: {
      description: 'A data cell: a `<td>`.',
      plainClass: 'byline-table-cell',
      moduleClass: 'table-cell',
    },
    footer: {
      description: 'The `<tfoot>`.',
      plainClass: 'byline-table-footer',
      moduleClass: 'table-footer',
    },
  },
} as const satisfies ComponentContract
