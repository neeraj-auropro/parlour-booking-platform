// End-to-end tests against the local emulators: phone sizes (UI checklist: 360 px Android Chrome and iPhone
// Safari) for every spec, and tablet and laptop for the owner specs (ADM-006). Run via `npm run test:e2e`, which starts the emulators and seeds them first.
import { existsSync, readFileSync } from 'node:fs'
import { defineConfig, devices } from '@playwright/test'
import { ALSO_WIDE, OWNER_SPECS, WIDE_ONLY } from './e2e/owner-specs'
import { ports } from './scripts/ports.mjs'

// Demo config for the app under test: .env if present, otherwise the committed .env.example.
function demoEnv(): Record<string, string> {
  const file = existsSync('.env') ? '.env' : '.env.example'
  const out: Record<string, string> = {}
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim())
    if (m) out[m[1]] = m[2]
  }
  return out
}

const env = demoEnv()
for (const key of ['SEED_OWNER_EMAIL', 'SEED_OWNER_PASSWORD']) process.env[key] ??= env[key]
// Every port follows PARLOUR_PORT_BASE (scripts/ports.mjs); unset, the app is served on 5174 as before.
const P = ports()
const PORT = P.e2e

export default defineConfig({
  testDir: 'e2e',
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: { baseURL: `http://127.0.0.1:${String(PORT)}`, trace: 'retain-on-failure' },
  projects: [
    {
      name: 'android',
      use: { ...devices['Pixel 7'], viewport: { width: 360, height: 780 } },
      testIgnore: WIDE_ONLY,
    },
    // CX-001's speed check and CX-013's installability check use Chrome DevTools, which WebKit lacks: Android only.
    {
      name: 'iphone',
      use: { ...devices['iPhone 14'] },
      testIgnore: ['home-speed.spec.ts', 'install.spec.ts', ...WIDE_ONLY],
    },
    // ADM-006 V-1 (and C-013): every owner spec also runs on a tablet and a laptop; customer specs stay phone-only.
    // LNG-001 V-6 defined the same two projects for its language layout spec: one pair, reused, never duplicated.
    {
      name: 'tablet',
      use: { ...devices['Desktop Chrome'], viewport: { width: 768, height: 1024 }, hasTouch: true },
      testMatch: [...OWNER_SPECS, ...WIDE_ONLY, ...ALSO_WIDE],
    },
    {
      name: 'laptop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
      testMatch: [...OWNER_SPECS, ...WIDE_ONLY, ...ALSO_WIDE],
    },
  ],
  webServer: {
    command: `npx --no-install vite --port ${String(PORT)} --strictPort --host 127.0.0.1`,
    url: `http://127.0.0.1:${String(PORT)}`,
    reuseExistingServer: false,
    timeout: 60_000,
    env: {
      ...Object.fromEntries(Object.entries(env).filter(([k]) => k.startsWith('VITE_'))),
      VITE_FIRESTORE_EMULATOR_HOST: `127.0.0.1:${String(P.firestore)}`,
      VITE_AUTH_EMULATOR_HOST: `127.0.0.1:${String(P.auth)}`,
    },
  },
})
