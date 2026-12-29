// Helper for launch-seed.mjs only: prints `TOKEN <access token>` from the Firebase CLI's own login, so the seed
// needs no key in the repository. launch-seed.mjs runs it through the pinned CLI and reads it from a pipe:
//
//   npx -y -p firebase-tools@15.38.1 node scripts/launch-token.mjs <project>
//
// It uses the CLI's own sign-in exactly as a `firebase` command does: the account from `firebase login`
// (the person signs in themselves), else Google's application default credentials. It never signs in,
// never opens a browser and saves nothing. Without a login it stops and says to run `firebase login`.
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'

const VERSION = '15.38.1'
const project = process.argv[2] ?? ''

// npx puts the pinned CLI's node_modules/.bin first on PATH; the package sits next to it.
const cli = (process.env.PATH ?? '')
  .split(path.delimiter)
  .map((dir) => path.join(dir, '..', 'firebase-tools'))
  .find((dir) => {
    const pkg = path.join(dir, 'package.json')
    return existsSync(pkg) && JSON.parse(readFileSync(pkg, 'utf8')).version === VERSION
  })
if (!cli) {
  console.error(`launch-token: run through npx -p firebase-tools@${VERSION} (the pinned CLI was not found)`)
  process.exit(1)
}

const load = createRequire(path.join(cli, 'package.json'))
const auth = load('./lib/auth.js')
const { requireAuth } = load('./lib/requireAuth.js')
const apiv2 = load('./lib/apiv2.js')
// The CLI's internals are not a public API: if this pinned version ever lacks them, say so plainly.
if (
  typeof auth.getProjectDefaultAccount !== 'function' ||
  typeof requireAuth !== 'function' ||
  typeof apiv2.getAccessToken !== 'function'
) {
  console.error(
    `launch-token: firebase-tools ${VERSION} no longer has the sign-in functions this helper uses`,
  )
  process.exit(1)
}

try {
  // As the CLI's own commands do: the account signed in for this folder (or the default one), then requireAuth.
  const account = auth.getProjectDefaultAccount(process.cwd())
  await requireAuth({
    project,
    projectId: project,
    cwd: process.cwd(),
    user: account?.user,
    tokens: account?.tokens,
  })
  const token = await apiv2.getAccessToken()
  if (!token) throw new Error('no token')
  process.stdout.write(`TOKEN ${token}\n`)
} catch (e) {
  // Only the CLI's own "please log in" is reported as not signed in; anything else (network, an expired login)
  // is shown as it is. Neither message carries a token.
  const message = e instanceof Error ? e.message : String(e)
  console.error(
    /firebase login|authenticat/i.test(message)
      ? 'launch-token: not signed in to the Firebase CLI. Run `firebase login` yourself first.'
      : `launch-token: could not get a token from the Firebase CLI login: ${message}`,
  )
  process.exit(1)
}
