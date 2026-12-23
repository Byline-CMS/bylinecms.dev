/**
 * Read-only scanner for `.env` files. It locates assignments without
 * re-serialising the file, so callers can edit one assignment in place or
 * append to the file and leave every other byte alone: comments, `export`
 * prefixes, lowercase keys, quoted multi-line values and inline comments.
 */

interface EnvAssignment {
  key: string
  /** False for `KEY=`, `KEY=""` and `KEY= # comment`. */
  hasValue: boolean
  /** Offset of the assignment in the scanned contents. */
  index: number
  /** The whole assignment as written, without its line terminator. */
  text: string
  /** Indentation and any `export ` prefix. */
  prefix: string
  /** Inline comment, or the empty string. */
  comment: string
}

// Follows the dotenv line grammar: optional `export`, a key, `=`, then a
// single-, double- or backtick-quoted value (which may span lines) or an
// unquoted value that ends at `#`. A quoted alternative consumes its
// continuation lines, so `KEY=value` text inside a multi-line value is not
// reported as an assignment.
const ASSIGNMENT =
  /^([ \t]*(?:export[ \t]+)?)([A-Za-z_][\w.-]*)[ \t]*=[ \t]*('(?:\\'|[^'])*'|"(?:\\"|[^"])*"|`(?:\\`|[^`])*`|[^#\r\n]*)[ \t]*(#[^\r\n]*)?$/gm

export function scanEnvAssignments(contents: string): EnvAssignment[] {
  const out: EnvAssignment[] = []
  // `$` does not match before `\r`, so scan a copy whose CRLF terminators
  // are padded to the same length; offsets stay valid for the original.
  for (const m of contents.replace(/\r\n/g, ' \n').matchAll(ASSIGNMENT)) {
    const text = contents.slice(m.index, m.index + m[0].length).replace(/[ \t\r]+$/, '')
    out.push({
      key: m[2] as string,
      hasValue: unquote((m[3] ?? '').trim()) !== '',
      index: m.index,
      text,
      prefix: m[1] ?? '',
      comment: (m[4] ?? '').trimEnd(),
    })
  }
  return out
}

/**
 * Keys whose value is non-empty when the file is loaded. `KEY=` (empty)
 * counts as missing. A key declared more than once takes its last
 * declaration, as it does when the file is loaded, so `KEY=value` followed
 * by `KEY=` is missing.
 */
export function envKeysWithValues(contents: string): Set<string> {
  const keys = new Set<string>()
  for (const a of scanEnvAssignments(contents)) {
    if (a.hasValue) keys.add(a.key)
    else keys.delete(a.key)
  }
  return keys
}

function unquote(value: string): string {
  const quote = value[0]
  if (value.length >= 2 && (quote === '"' || quote === "'" || quote === '`')) {
    if (value.endsWith(quote)) return value.slice(1, -1)
  }
  return value
}
