// Starts the reference application's production build and requests two pages.
//
// A bundled server can fail in ways that neither the dev server nor a unit test
// shows, because the failure exists only in the bundle: for example a module
// that is evaluated in a different order once it is bundled. Such a failure
// makes every request answer 500. This check fails when that happens.
//
// It needs the built application (`pnpm build`) and a PostgreSQL test database:
// the server runs its search and analytics migrations when it starts. It reads
// `BYLINE_DB_POSTGRES_CONNECTION_STRING` from the environment, or from
// `packages/db-postgres/.env.test`, and refuses a database whose name does not
// end in `_test`.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { fileURLToPath } from 'node:url'

const here = (file) => fileURLToPath(new URL(file, import.meta.url))
const KEY = 'BYLINE_DB_POSTGRES_CONNECTION_STRING'

function connectionString() {
  if (process.env[KEY]) return process.env[KEY]
  const file = here('../../../../packages/db-postgres/.env.test')
  const line = existsSync(file)
    ? readFileSync(file, 'utf8')
        .split('\n')
        .find((entry) => entry.startsWith(`${KEY}=`))
    : undefined
  return line?.slice(KEY.length + 1).trim()
}

const database = connectionString()
assert.ok(database, `${KEY} is not set and packages/db-postgres/.env.test does not provide it`)
assert.match(
  new URL(database).pathname,
  /_test$/,
  'refusing to start the production build against a database whose name does not end in _test'
)

const entry = here('../../.output/server/index.mjs')
assert.ok(existsSync(entry), 'no production build found: run `pnpm build` in apps/webapp first')

const port = await new Promise((resolve) => {
  const probe = createServer().listen(0, '127.0.0.1', () => {
    const { port } = probe.address()
    probe.close(() => resolve(port))
  })
})
const base = `http://127.0.0.1:${port}`

let log = ''
const server = spawn(process.execPath, [entry], {
  cwd: here('../../'),
  env: {
    ...process.env,
    NODE_ENV: 'production',
    HOST: '127.0.0.1',
    PORT: String(port),
    [KEY]: database,
    BYLINE_JWT_SECRET: randomBytes(48).toString('base64url'),
    VITE_SERVER_URL: `${base}/`,
  },
  stdio: ['ignore', 'pipe', 'pipe'],
})
server.stdout.on('data', (chunk) => {
  log += chunk
})
server.stderr.on('data', (chunk) => {
  log += chunk
})

try {
  let ready = false
  for (let attempt = 0; attempt < 200 && !ready; attempt++) {
    ready = await fetch(base, { redirect: 'manual' }).then(
      () => true,
      () => new Promise((resolve) => setTimeout(() => resolve(false), 100))
    )
  }
  assert.ok(ready, 'the production server did not start')

  for (const path of ['/sign-in', '/admin']) {
    const response = await fetch(`${base}${path}`, { redirect: 'manual' })
    assert.ok(
      response.status < 400,
      `${path} answered ${response.status}; expected a page or a redirect`
    )
  }
  console.log('Production build: the server started and answered /sign-in and /admin.')
} catch (error) {
  console.error(`--- production server output ---\n${log}--- end of output ---`)
  throw error
} finally {
  server.kill()
}
