// Starts the Auth + Firestore emulators on this worktree's ports (scripts/ports.mjs):
//
//   node scripts/emulators.mjs start              npm run emulators
//   node scripts/emulators.mjs exec "<command>"   npm run test:rules / test:e2e (more arguments are
//                                                 added to the command: npm run test:e2e -- --grep x)
//   node scripts/emulators.mjs ports              print the ports, start nothing
//
// Without PARLOUR_PORT_BASE this runs exactly the command it replaced, with ../firebase.json.
// With a base (a number, or `auto` for this worktree's stable free base) it first checks that every
// port is free, writes ../firebase.<base>.local.json (git-ignored) with the moved ports, and passes
// PARLOUR_PORT_BASE=<number> on to the command (Playwright, the seed and the rules tests read it).
import { spawn } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { emulatorConfig, isFree, parseBase, portsFor, stableBase } from './ports.mjs'

const FIREBASE_TOOLS = 'firebase-tools@15.38.1'
const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const ROOT = path.resolve(WEB, '..')

const [mode, first, ...more] = process.argv.slice(2)
// Arguments added to the command (and the fallback below) go through a shell: cmd.exe on Windows,
// which escapes a quote by doubling it; POSIX shells take a backslash.
const quote = (a) =>
  /[\s"&|<>^]/.test(a) ? `"${a.replaceAll('"', process.platform === 'win32' ? '""' : '\\"')}"` : a
const command = [first, ...more.map(quote)].join(' ')
if (!['start', 'exec', 'ports'].includes(mode) || (mode === 'exec' && !first)) {
  console.error('usage: node scripts/emulators.mjs start | exec "<command>" | ports')
  process.exit(2)
}

const raw = (process.env.PARLOUR_PORT_BASE ?? '').trim()
let base
try {
  base = raw === 'auto' ? await stableBase(ROOT) : parseBase(raw)
} catch (e) {
  console.error(e instanceof Error ? e.message : String(e))
  process.exit(2)
}
const p = portsFor(base)

if (mode === 'ports') {
  console.log(`PARLOUR_PORT_BASE=${base === undefined ? '(unset: default ports)' : String(base)}`)
  for (const [name, port] of Object.entries(p)) console.log(`  ${name.padEnd(9)} ${String(port)}`)
  process.exit(0)
}

let config = '../firebase.json'
const env = { ...process.env }
if (base === undefined) {
  delete env.PARLOUR_PORT_BASE
} else {
  const busy = []
  for (const port of Object.values(p)) if (!(await isFree(port))) busy.push(port)
  if (busy.length) {
    console.error(
      `PARLOUR_PORT_BASE=${String(base)}: ports already in use: ${busy.join(', ')}. Pick another base.`,
    )
    process.exit(1)
  }
  const file = `firebase.${String(base)}.local.json`
  const json = JSON.parse(readFileSync(path.join(ROOT, 'firebase.json'), 'utf8'))
  writeFileSync(path.join(ROOT, file), JSON.stringify(emulatorConfig(json, p), null, 2) + '\n')
  config = `../${file}`
  env.PARLOUR_PORT_BASE = String(base)
  console.log(
    `Emulators on PARLOUR_PORT_BASE=${String(base)}: Firestore ${String(p.firestore)}, Auth ${String(p.auth)}`,
  )
}

const args = [
  'exec',
  '--yes',
  '--engine-strict=false',
  `--package=${FIREBASE_TOOLS}`,
  '--',
  'firebase',
  '--project',
  'demo-parlour',
  '--config',
  config,
  `emulators:${mode}`,
  '--only',
  'auth,firestore',
  ...(mode === 'exec' ? [command] : []),
]
// Under `npm run`, npm_execpath is npm's own CLI script: run it with this Node, no shell, so the
// command reaches firebase-tools as one argument. Run directly, fall back to `npm` through a shell.
const npmCli = process.env.npm_execpath
const child =
  npmCli && /\.c?js$/.test(npmCli)
    ? spawn(process.execPath, [npmCli, ...args], { cwd: WEB, env, stdio: 'inherit' })
    : spawn('npm', args.map(quote), {
        cwd: WEB,
        env,
        stdio: 'inherit',
        shell: true,
      })
child.on('error', (e) => {
  console.error(`could not start npm: ${e.message}`)
  process.exit(1)
})
child.on('exit', (code, signal) => {
  process.exit(code ?? (signal ? 1 : 0))
})
// Ctrl+C reaches firebase-tools too (same console); stay until it has stopped the emulators, so the
// prompt only comes back once the ports are free again.
for (const sig of ['SIGINT', 'SIGTERM', 'SIGBREAK']) process.on(sig, () => undefined)
