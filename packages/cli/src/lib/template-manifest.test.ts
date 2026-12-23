import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

/**
 * Every template the CLI copies into a host is listed in
 * `template-manifest.json` with one of four statuses:
 *
 *   - `exact`: byte-for-byte equal to the named file in the reference
 *     application. A change to either side fails here until both match.
 *   - `forked`: differs from the named file on purpose; `reason` says why.
 *   - `unreviewed`: differs from the named file and nobody has recorded
 *     whether the difference is intended. This is a list of work to do. Its
 *     length is pinned, so reviewing an entry means lowering the number below
 *     in the same change, and the list cannot grow back afterwards.
 *   - `template-only`: has no counterpart in the reference application.
 *
 * A template that is not listed fails, so a new file has to be classified
 * when it is added.
 *
 * The reference files are outside this package. `turbo.json` lists their
 * directories as inputs of this package's test task, so a change to a
 * reference file reruns these tests; a reference under a new directory has to
 * be added there.
 */

type Entry =
  | { status: 'exact'; reference: string }
  | { status: 'forked'; reference: string; reason: string }
  | { status: 'unreviewed'; reference: string }
  | { status: 'template-only' }

const here = dirname(fileURLToPath(import.meta.url))
const packageRoot = resolve(here, '../..')
const repositoryRoot = resolve(packageRoot, '../..')
const templatesRoot = resolve(packageRoot, 'src/templates')

const manifest = JSON.parse(
  readFileSync(resolve(packageRoot, 'template-manifest.json'), 'utf8')
) as { templates: Record<string, Entry> }
const entries = Object.entries(manifest.templates)

/** The exact number of `unreviewed` entries. Lower it as entries are reviewed. */
const UNREVIEWED_COUNT = 59

function listTemplates(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name)
    return entry.isDirectory()
      ? listTemplates(path)
      : [relative(templatesRoot, path).split('\\').join('/')]
  })
}

const template = (path: string) => readFileSync(resolve(templatesRoot, path), 'utf8')
const reference = (path: string) => readFileSync(resolve(repositoryRoot, path), 'utf8')

describe('CLI template manifest', () => {
  it('lists every template file and nothing else', () => {
    expect(Object.keys(manifest.templates).sort()).toEqual(listTemplates(templatesRoot).sort())
  })

  it('names references only under the directories the test task watches', () => {
    const turbo = JSON.parse(readFileSync(resolve(repositoryRoot, 'turbo.json'), 'utf8'))
    const watched = (turbo.tasks['@byline/cli#test'].inputs as string[])
      .filter((input) => input.startsWith('$TURBO_ROOT$/'))
      .map((input) => input.slice('$TURBO_ROOT$/'.length).replace(/\*\*$/, ''))
    const unwatched = entries
      .flatMap(([, entry]) => ('reference' in entry ? [entry.reference] : []))
      .filter((file) => !watched.some((prefix) => file.startsWith(prefix)))
    expect(unwatched).toEqual([])
  })

  it('uses only the four statuses', () => {
    const unknown = entries.filter(
      ([, entry]) => !['exact', 'forked', 'unreviewed', 'template-only'].includes(entry.status)
    )
    expect(unknown.map(([path]) => path)).toEqual([])
  })

  it('keeps every exact template equal to its reference file', () => {
    const drifted = entries
      .filter(([, entry]) => entry.status === 'exact')
      .filter(([path, entry]) => {
        const file = (entry as { reference: string }).reference
        return !existsSync(resolve(repositoryRoot, file)) || template(path) !== reference(file)
      })
      .map(([path]) => path)
    expect(drifted).toEqual([])
  })

  it('gives every forked template a reason', () => {
    const unexplained = entries
      .filter(([, entry]) => entry.status === 'forked')
      .filter(([, entry]) => ((entry as { reason?: string }).reason ?? '').trim().length < 20)
      .map(([path]) => path)
    expect(unexplained).toEqual([])
  })

  it('names an existing, different reference for every forked or unreviewed template', () => {
    const wrong = entries
      .filter(([, entry]) => entry.status === 'forked' || entry.status === 'unreviewed')
      .filter(([path, entry]) => {
        const file = (entry as { reference: string }).reference
        // A template that has become equal to its reference should be marked
        // `exact`, so that it stays equal.
        return !existsSync(resolve(repositoryRoot, file)) || template(path) === reference(file)
      })
      .map(([path]) => path)
    expect(wrong).toEqual([])
  })

  it('has exactly the recorded number of unreviewed differences', () => {
    const unreviewed = entries.filter(([, entry]) => entry.status === 'unreviewed')
    expect(unreviewed.length).toBe(UNREVIEWED_COUNT)
  })
})
