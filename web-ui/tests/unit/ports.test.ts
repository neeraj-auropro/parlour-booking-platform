// Per-worktree ports (chore): one variable, PARLOUR_PORT_BASE, moves every local port, so several
// worktrees can run the emulators and the e2e servers at the same time. Unset = today's ports.
import { createServer, type Server } from 'node:net'
import { afterEach, describe, expect, it } from 'vitest'
import {
  AUTO_FIRST,
  AUTO_SLOTS,
  DEFAULT_PORTS,
  devServer,
  emulatorConfig,
  hashSlot,
  isFree,
  parseBase,
  ports,
  portsFor,
  SLOT,
  stableBase,
} from '../../scripts/ports.mjs'

describe('ports', () => {
  it('without PARLOUR_PORT_BASE every port is the one used before (CI and existing runs unchanged)', () => {
    expect(ports({})).toEqual({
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
    expect(ports({ PARLOUR_PORT_BASE: '' })).toEqual(DEFAULT_PORTS)
    expect(ports({ PARLOUR_PORT_BASE: '  ' })).toEqual(DEFAULT_PORTS)
  })

  it('a base gives ten consecutive ports, one per server', () => {
    const p = ports({ PARLOUR_PORT_BASE: '21000' })
    expect(p).toEqual({
      firestore: 21000,
      auth: 21001,
      hub: 21002,
      logging: 21003,
      websocket: 21004,
      e2e: 21005,
      speed: 21006,
      install: 21007,
      dev: 21008,
      preview: 21009,
    })
    expect(new Set(Object.values(p)).size).toBe(SLOT)
    expect(portsFor(undefined)).toEqual(DEFAULT_PORTS)
  })

  it('rejects a base that is not a whole number in range, and an unresolved "auto"', () => {
    for (const bad of ['abc', '20000.5', '-1', '80', '65530', '2e4']) {
      expect(() => parseBase(bad), bad).toThrow(/PARLOUR_PORT_BASE/)
    }
    expect(() => ports({ PARLOUR_PORT_BASE: 'auto' })).toThrow(/auto/)
    expect(parseBase('1024')).toBe(1024)
    expect(parseBase(' 30000 ')).toBe(30000)
  })

  it('a worktree path always maps to the same slot, whatever its case or slashes', () => {
    const a = 'D:\\AuroPro\\Work-Tracker\\parlour-booking-platform\\.claude\\worktrees\\one'
    expect(hashSlot(a)).toBe(hashSlot(a))
    expect(hashSlot(a)).toBe(hashSlot(a.toLowerCase().replaceAll('\\', '/')))
    expect(hashSlot(a + '\\')).toBe(hashSlot(a))
    expect(hashSlot(a)).toBeGreaterThanOrEqual(0)
    expect(hashSlot(a)).toBeLessThan(AUTO_SLOTS)
    const slots = new Set(['one', 'two', 'three', 'four', 'five', 'six'].map((n) => hashSlot(`D:/w/${n}`)))
    expect(slots.size).toBe(6)
  })

  it('auto picks the worktree slot, or the next slot whose ten ports are all free', async () => {
    const dir = 'D:/w/one'
    const first = AUTO_FIRST + hashSlot(dir) * SLOT
    expect(await stableBase(dir, () => Promise.resolve(true))).toBe(first)
    // one busy port in the preferred slot moves the whole base on by one slot
    const busy = (port: number) => Promise.resolve(port !== first + 7)
    const next = await stableBase(dir, busy)
    expect(next).toBe(hashSlot(dir) === AUTO_SLOTS - 1 ? AUTO_FIRST : first + SLOT)
    await expect(stableBase(dir, () => Promise.resolve(false))).rejects.toThrow(/no free/)
  })

  it('auto bases stay below the Windows dynamic port range (49152+)', () => {
    expect(AUTO_FIRST).toBeGreaterThanOrEqual(1024)
    expect(AUTO_FIRST + AUTO_SLOTS * SLOT).toBeLessThanOrEqual(49152)
  })

  describe('isFree', () => {
    let server: Server | undefined
    afterEach(async () => {
      const open = server
      server = undefined
      if (open?.listening) await new Promise((r) => open.close(r))
    })

    it('is false for a port something listens on and true once it is closed', async () => {
      server = createServer()
      await new Promise<void>((r) => server?.listen(0, '127.0.0.1', r))
      const address = server.address()
      const port = typeof address === 'object' && address ? address.port : 0
      expect(await isFree(port)).toBe(false)
      await new Promise((r) => server?.close(r))
      server = undefined
      expect(await isFree(port)).toBe(true)
    })
  })

  it('the emulator config moves every emulator port and keeps the rules and the UI off', () => {
    const base = { firestore: { rules: 'firestore.rules' }, emulators: { ui: { enabled: false } } }
    const cfg = emulatorConfig(base, portsFor(22000))
    expect(cfg).toEqual({
      firestore: { rules: 'firestore.rules' },
      emulators: {
        auth: { host: '127.0.0.1', port: 22001 },
        firestore: { host: '127.0.0.1', port: 22000, websocketPort: 22004 },
        hub: { host: '127.0.0.1', port: 22002 },
        logging: { host: '127.0.0.1', port: 22003 },
        ui: { enabled: false },
      },
    })
    expect(base.emulators).toEqual({ ui: { enabled: false } }) // not changed in place
  })

  it('only the dev server of a moved worktree gets its ports and emulator addresses, never a build or a test', () => {
    const moved = { PARLOUR_PORT_BASE: '21000' }
    expect(devServer('serve', moved)).toEqual({
      server: { port: 21008, strictPort: true },
      preview: { port: 21009, strictPort: true },
      env: { VITE_FIRESTORE_EMULATOR_HOST: '127.0.0.1:21000', VITE_AUTH_EMULATOR_HOST: '127.0.0.1:21001' },
    })
    // a production bundle inlines every VITE_ variable, so a build must never see the emulator addresses (FND-006 AC-2)
    expect(devServer('build', moved).env).toEqual({})
    expect(devServer('build', moved).preview).toEqual({ port: 21009, strictPort: true })
    expect(devServer('serve', { ...moved, VITEST: 'true' })).toEqual({ env: {} })
    expect(devServer('serve', {})).toEqual({ env: {} })
    expect(devServer('serve', { PARLOUR_PORT_BASE: 'auto' })).toEqual({ env: {} })
  })
})
