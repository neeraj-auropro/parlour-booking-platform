// Go-live P3 (G3): a production build fails at build time when it would point at a demo or missing
// Firebase project, instead of building an app that only shows an error screen to customers.
// `--mode check` builds the same bundle for CI and the tests, which never deploy it.
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { buildRefusal } from '../../scripts/build-guard.mjs'

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

describe('build guard', () => {
  it('refuses a production build without a real project', () => {
    for (const projectId of [undefined, '', '  ', 'demo-parlour', 'demo-x']) {
      expect(buildRefusal({ command: 'build', mode: 'production', projectId }), String(projectId)).toMatch(
        /\.env\.production/,
      )
    }
  })

  it('allows a production build for a real project', () => {
    expect(buildRefusal({ command: 'build', mode: 'production', projectId: 'parlour-a1' })).toBeUndefined()
  })

  it('allows the check build, the dev server and the tests with demo values', () => {
    expect(buildRefusal({ command: 'build', mode: 'check', projectId: 'demo-parlour' })).toBeUndefined()
    expect(buildRefusal({ command: 'build', mode: 'check', projectId: undefined })).toBeUndefined()
    expect(buildRefusal({ command: 'serve', mode: 'development', projectId: 'demo-parlour' })).toBeUndefined()
    expect(buildRefusal({ command: 'serve', mode: 'test', projectId: undefined })).toBeUndefined()
  })

  it('vite build stops before bundling when the project is a demo one', () => {
    const out = mkdtempSync(path.join(tmpdir(), 'p3-guard-'))
    try {
      const vite = path.join(WEB, 'node_modules', 'vite', 'bin', 'vite.js')
      const env = Object.fromEntries(
        Object.entries(process.env).filter(([k]) => k !== 'NODE_ENV' && !k.startsWith('VITEST')),
      )
      // The shell's value wins over any local .env file, so this holds on every machine.
      const r = spawnSync(
        process.execPath,
        [vite, 'build', '--outDir', out, '--emptyOutDir', '--logLevel', 'error'],
        { cwd: WEB, encoding: 'utf8', env: { ...env, VITE_FIREBASE_PROJECT_ID: 'demo-parlour' } },
      )
      expect(r.status).not.toBe(0)
      expect(`${r.stdout}\n${r.stderr}`).toContain(
        "Refusing a production build for Firebase project 'demo-parlour'",
      )
    } finally {
      rmSync(out, { recursive: true, force: true })
    }
  }, 60_000)
})
