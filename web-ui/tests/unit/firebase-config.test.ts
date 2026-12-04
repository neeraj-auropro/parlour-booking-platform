// @vitest-environment node
// FND-006: Firebase config comes from the environment; development may use the emulators,
// production never does.
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import { describe, expect, it } from 'vitest'
import { firebaseSettings } from '../../src/firebase/config'

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const DEMO = {
  VITE_FIREBASE_API_KEY: 'demo-api-key',
  VITE_FIREBASE_AUTH_DOMAIN: 'demo-parlour.firebaseapp.com',
  VITE_FIREBASE_PROJECT_ID: 'demo-parlour',
  VITE_FIREBASE_APP_ID: 'demo-app',
}

describe('firebase config', () => {
  it('AC-1: in development with VITE_USE_EMULATORS=true the app connects to the emulators', () => {
    const s = firebaseSettings({ ...DEMO, DEV: true, PROD: false, VITE_USE_EMULATORS: 'true' })
    expect(s.emulators).toBe(true)
    expect(s.options.projectId).toBe('demo-parlour')
  })

  it('AC-2: production settings never use emulators, even if VITE_USE_EMULATORS is true', () => {
    const s = firebaseSettings({
      VITE_FIREBASE_API_KEY: 'k',
      VITE_FIREBASE_AUTH_DOMAIN: 'parlour-prod.firebaseapp.com',
      VITE_FIREBASE_PROJECT_ID: 'parlour-prod',
      VITE_FIREBASE_APP_ID: 'a',
      DEV: false,
      PROD: true,
      VITE_USE_EMULATORS: 'true',
    })
    expect(s.emulators).toBe(false)
    expect(s.options.projectId).toBe('parlour-prod')
    expect(() => firebaseSettings({ ...DEMO, DEV: false, PROD: true })).toThrow(/real Firebase project/)
    expect(() => firebaseSettings({ DEV: false, PROD: true })).toThrow(/real Firebase project/)
  })

  it('AC-2: a production build points at the configured project and contains no emulator connection', async () => {
    const out = mkdtempSync(path.join(tmpdir(), 'fnd006-build-'))
    const saved = { ...process.env }
    try {
      Object.assign(process.env, {
        VITE_FIREBASE_API_KEY: 'prod-key',
        VITE_FIREBASE_AUTH_DOMAIN: 'parlour-prod-check.firebaseapp.com',
        VITE_FIREBASE_PROJECT_ID: 'parlour-prod-check',
        VITE_FIREBASE_APP_ID: 'prod-app',
        VITE_USE_EMULATORS: 'true',
      })
      delete process.env.NODE_ENV
      await build({
        root: WEB,
        configFile: false,
        mode: 'production',
        logLevel: 'silent',
        envDir: out, // ignore any local .env: only the variables set above
        build: {
          outDir: out,
          emptyOutDir: false,
          minify: true,
          lib: {
            entry: path.join(WEB, 'src', 'firebase', 'index.ts'),
            formats: ['es'],
            fileName: 'firebase-check',
          },
        },
      })
      const js = readdirSync(out)
        .filter((f) => f.endsWith('.js'))
        .map((f) => readFileSync(path.join(out, f), 'utf8'))
        .join('\n')
      expect(js).toContain('parlour-prod-check')
      expect(js).not.toContain('127.0.0.1')
      expect(js).not.toMatch(/\b(9099|8080)\b/)
      expect(js).not.toContain('demo-parlour')
    } finally {
      process.env = saved
      rmSync(out, { recursive: true, force: true })
    }
  }, 120_000)
})
