// Every local port the emulators and the test servers use, from ONE variable, so several git
// worktrees can run the full suite at the same time (CONTRIBUTING §2b).
//
//   PARLOUR_PORT_BASE unset or empty  today's fixed ports (CI and existing runs unchanged)
//   PARLOUR_PORT_BASE=<n>             n … n+9, one port per server (OFFSETS below)
//   PARLOUR_PORT_BASE=auto            resolved by scripts/emulators.mjs to a free base that is stable
//                                     for this worktree's path; its child processes see the number
import { createServer } from 'node:net'

/** The ports used before this was configurable: Firebase's defaults, our e2e servers, Vite's own. */
export const DEFAULT_PORTS = Object.freeze({
  firestore: 8080,
  auth: 9099,
  hub: 4400,
  logging: 4500,
  websocket: 9150,
  e2e: 5174,
  speed: 5175,
  install: 5176,
  dev: 5173,
  preview: 4173,
})
const OFFSETS = {
  firestore: 0,
  auth: 1,
  hub: 2,
  logging: 3,
  websocket: 4,
  e2e: 5,
  speed: 6,
  install: 7,
  dev: 8,
  preview: 9,
}
/** Ports per base. */
export const SLOT = 10
// auto bases: 20000 … 29990, below the Windows dynamic range (49152+) and its Hyper-V exclusions.
export const AUTO_FIRST = 20000
export const AUTO_SLOTS = 1000

/** The base as a number; undefined when unset (today's ports). Throws for anything invalid. */
export function parseBase(value) {
  const text = (value ?? '').trim()
  if (text === '') return undefined
  if (text === 'auto')
    throw new Error(
      'PARLOUR_PORT_BASE=auto is resolved by scripts/emulators.mjs (npm run test:e2e / test:rules / emulators); ' +
        'run through those, or set a number.',
    )
  const n = /^\d+$/.test(text) ? Number(text) : NaN
  if (!Number.isInteger(n) || n < 1024 || n + SLOT - 1 > 65535)
    throw new Error(
      `PARLOUR_PORT_BASE must be a whole number from 1024 to ${String(65536 - SLOT)}, got "${text}".`,
    )
  return n
}

/** Every port for a base (undefined = today's ports). */
export function portsFor(base) {
  if (base === undefined) return { ...DEFAULT_PORTS }
  return Object.fromEntries(Object.entries(OFFSETS).map(([name, offset]) => [name, base + offset]))
}

/** Every port for this environment. */
export function ports(env = process.env) {
  return portsFor(parseBase(env.PARLOUR_PORT_BASE))
}

/** A slot from 0 to AUTO_SLOTS-1 that depends only on the worktree path (FNV-1a, case and slashes ignored). */
export function hashSlot(dir) {
  const key = dir.replaceAll('\\', '/').replace(/\/+$/, '').toLowerCase()
  let h = 0x811c9dc5
  for (const ch of key) {
    h ^= ch.codePointAt(0) ?? 0
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h % AUTO_SLOTS
}

/** True when nothing listens on 127.0.0.1:port (and we may listen there). */
export function isFree(port) {
  return new Promise((resolve) => {
    const server = createServer()
    server.unref()
    server.once('error', () => {
      resolve(false)
    })
    server.listen({ port, host: '127.0.0.1', exclusive: true }, () => {
      server.close(() => {
        resolve(true)
      })
    })
  })
}

/**
 * The worktree's own base, or the next one whose ten ports are all free. The same worktree gets the
 * same base run after run; two worktrees only share a preferred slot by hash collision, and then the
 * second one moves on because the first one's ports are taken.
 */
export async function stableBase(dir, free = isFree) {
  const start = hashSlot(dir)
  for (let i = 0; i < AUTO_SLOTS; i++) {
    const base = AUTO_FIRST + ((start + i) % AUTO_SLOTS) * SLOT
    let ok = true
    for (const port of Object.values(portsFor(base))) {
      if (!(await free(port))) {
        ok = false
        break
      }
    }
    if (ok) return base
  }
  throw new Error(
    `no free port base between ${String(AUTO_FIRST)} and ${String(AUTO_FIRST + AUTO_SLOTS * SLOT)}`,
  )
}

/**
 * Vite settings for a worktree that moved its ports (PARLOUR_PORT_BASE=<n>): its own dev and preview
 * ports, and — for the dev server only — its emulator addresses as VITE_ variables. Never for a build
 * (a production bundle inlines every VITE_ variable: FND-006 AC-2) or under Vitest. Unset or `auto`
 * (which only scripts/emulators.mjs resolves): nothing changes.
 */
export function devServer(command, env = process.env) {
  const text = (env.PARLOUR_PORT_BASE ?? '').trim()
  if (env.VITEST || !/^\d+$/.test(text)) return { env: {} }
  const p = portsFor(parseBase(text))
  return {
    server: { port: p.dev, strictPort: true },
    preview: { port: p.preview, strictPort: true },
    env:
      command === 'serve'
        ? {
            VITE_FIRESTORE_EMULATOR_HOST: `127.0.0.1:${String(p.firestore)}`,
            VITE_AUTH_EMULATOR_HOST: `127.0.0.1:${String(p.auth)}`,
          }
        : {},
  }
}

/** firebase.json with every emulator (and the hub and logging servers) moved to `p`; the UI stays off. */
export function emulatorConfig(firebaseJson, p) {
  const host = '127.0.0.1'
  return {
    ...firebaseJson,
    emulators: {
      ...firebaseJson.emulators,
      auth: { host, port: p.auth },
      firestore: { host, port: p.firestore, websocketPort: p.websocket },
      hub: { host, port: p.hub },
      logging: { host, port: p.logging },
      ui: { enabled: false },
    },
  }
}
