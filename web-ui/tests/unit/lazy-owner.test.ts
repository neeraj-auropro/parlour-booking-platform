// @vitest-environment node
// FND-005 V-1: owner routes are lazy-loaded, so customers never download admin code. Builds the
// real app and inspects what the customer entry (the script index.html loads) contains.
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const OWNER_MARK = 'owner-area'

describe('lazy owner code', () => {
  it('V-1: owner routes are a separate lazy chunk that the customer entry does not load', () => {
    const out = mkdtempSync(path.join(tmpdir(), 'fnd005-build-'))
    try {
      const vite = path.join(WEB, 'node_modules', 'vite', 'bin', 'vite.js')
      const r = spawnSync(
        process.execPath,
        // --mode check: the same production bundle, without a real Firebase project (go-live P3)
        [vite, 'build', '--mode', 'check', '--outDir', out, '--emptyOutDir', '--logLevel', 'error'],
        {
          cwd: WEB,
          encoding: 'utf8',
          // a production build, as users get it (Vitest sets NODE_ENV=test)
          env: Object.fromEntries(
            Object.entries(process.env).filter(([k]) => k !== 'NODE_ENV' && !k.startsWith('VITEST')),
          ),
        },
      )
      expect(r.status, `${r.stdout}\n${r.stderr}`).toBe(0)
      const html = readFileSync(path.join(out, 'index.html'), 'utf8')
      const entryName = /<script[^>]+src="\/assets\/([^"]+\.js)"/.exec(html)?.[1]
      expect(entryName).toBeTruthy()
      const assets = path.join(out, 'assets')
      const js = readdirSync(assets).filter((f) => f.endsWith('.js'))
      const entry = readFileSync(path.join(assets, String(entryName)), 'utf8')
      const ownerChunks = js.filter(
        (f) => f !== entryName && readFileSync(path.join(assets, f), 'utf8').includes(OWNER_MARK),
      )
      // every owner module (layout + pages) carries data-area="owner-area"
      expect(ownerChunks.length, 'owner chunks exist').toBeGreaterThanOrEqual(2)
      expect(entry.includes(OWNER_MARK), 'entry contains owner code').toBe(false)
      for (const chunk of ownerChunks) {
        expect(html, `${chunk} is not preloaded by index.html`).not.toContain(chunk)
        expect(entry, `${chunk} is loaded on demand`).toMatch(
          new RegExp(`import\\([^)]*${chunk.replace('.', '\\.')}`),
        )
        expect(entry, `${chunk} is not imported statically`).not.toMatch(
          new RegExp(`(^|[;\\n])\\s*import[^(]*["'][^"']*${chunk.replace('.', '\\.')}`),
        )
      }
    } finally {
      rmSync(out, { recursive: true, force: true })
    }
  }, 60_000)
})
