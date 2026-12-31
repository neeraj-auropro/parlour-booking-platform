// CX-013 on the production build (the service worker is registered in production only), Android project only
// (playwright.config.ts): Chrome DevTools reports installability, which WebKit (the iPhone project) cannot.
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { expect, test } from '@playwright/test'
import { translate } from '../src/i18n/catalogue'
import { ports } from '../scripts/ports.mjs'

const PORT = ports().install // 5176 unless PARLOUR_PORT_BASE moves it
const URL_ = `http://127.0.0.1:${String(PORT)}/`
let preview: ChildProcess | undefined
let outDir = ''

test.beforeAll(async () => {
  test.setTimeout(180_000)
  outDir = mkdtempSync(path.join(tmpdir(), 'cx013-pwa-'))
  const vite = path.join('node_modules', 'vite', 'bin', 'vite.js')
  const env = {
    ...process.env,
    VITE_USE_EMULATORS: 'false',
    VITE_FIREBASE_API_KEY: 'pwa-key',
    VITE_FIREBASE_PROJECT_ID: 'cx013-pwa',
    VITE_FIREBASE_AUTH_DOMAIN: 'cx013-pwa.firebaseapp.com',
    VITE_FIREBASE_APP_ID: 'pwa-app',
    NODE_ENV: 'production',
  }
  const built = spawnSync(
    process.execPath,
    [vite, 'build', '--outDir', outDir, '--emptyOutDir', '--logLevel', 'error'],
    { env, encoding: 'utf8' },
  )
  expect(built.status, `${built.stdout}\n${built.stderr}`).toBe(0)
  preview = spawn(
    process.execPath,
    [vite, 'preview', '--outDir', outDir, '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'],
    { env, stdio: 'ignore' },
  )
  await expect
    .poll(
      async () => {
        try {
          return (await fetch(URL_)).ok
        } catch {
          return false
        }
      },
      { timeout: 30_000 },
    )
    .toBe(true)
})

test.afterAll(() => {
  preview?.kill()
  if (outDir) rmSync(outDir, { recursive: true, force: true })
})

test.beforeEach(async ({ page }) => {
  // The build points at a made-up project: its Firestore reads are refused here, never sent to Google.
  await page.route('https://firestore.googleapis.com/**', (route) => route.abort())
})

/** Waits until the service worker is active and controls the page (it does from the second load on). */
async function controlled(page: import('@playwright/test').Page) {
  await page.goto(URL_)
  await page.evaluate('navigator.serviceWorker.ready.then(() => true)')
  await page.reload()
  await expect.poll(() => page.evaluate('navigator.serviceWorker.controller !== null')).toBe(true)
}

test('AC-1: the production build is installable on Android Chrome (no installability errors)', async ({
  page,
}) => {
  await controlled(page)
  const cdp = await page.context().newCDPSession(page)
  const manifest = (await cdp.send('Page.getAppManifest')) as { url: string; errors: unknown[] }
  expect(manifest.url).toBe(`${URL_}manifest.webmanifest`)
  expect(manifest.errors).toEqual([])
  const { installabilityErrors } = (await cdp.send('Page.getInstallabilityErrors')) as {
    installabilityErrors: unknown[]
  }
  // Chrome's own check: manifest, icons, start URL, full-screen display and secure origin all pass.
  expect(installabilityErrors).toEqual([])
})

const OFFLINE = "You're offline. Booking needs internet — you can still look around."

test('LNG-001 V-5: installed and offline, Telugu still has its font (cached by the service worker)', async ({
  page,
  context,
}) => {
  await page.addInitScript("localStorage.setItem('parlour-lang', 'te')")
  await page.goto(URL_)
  await page.evaluate('navigator.serviceWorker.ready.then(() => true)')
  await expect
    .poll(() =>
      page.evaluate(
        "caches.keys().then((k) => Promise.all(k.map((n) => caches.open(n).then((c) => c.keys())))).then((r) => r.flat().some((q) => q.url.includes('noto-sans-telugu')))",
      ),
    )
    .toBe(true)
  await context.setOffline(true)
  try {
    await page.reload()
    await expect(page.getByRole('link', { name: translate('te', 'home.bookNow') })).toBeVisible()
    expect(
      await page.evaluate(
        "document.fonts.ready.then(() => [...document.fonts].some((f) => f.family.includes('Noto Sans Telugu') && f.status === 'loaded'))",
      ),
    ).toBe(true)
  } finally {
    await context.setOffline(false)
  }
})

test('V-1: after one visit, offline, the app shell opens and says booking needs internet', async ({
  page,
  context,
}) => {
  // One visit only (no warm-up reload): she scans the QR code, installs, and later opens the app without internet.
  await page.goto(URL_)
  await page.evaluate('navigator.serviceWorker.ready.then(() => true)')
  // Installed: every built file is cached (the worker lists them), not only what this first visit loaded.
  await expect
    .poll(() =>
      page.evaluate(
        'caches.keys().then((k) => Promise.all(k.map((n) => caches.open(n).then((c) => c.keys())))).then((r) => r.flat().length)',
      ),
    )
    .toBeGreaterThan(5)
  await expect(page.getByTestId('offline-notice')).toBeEmpty()
  await context.setOffline(true)
  try {
    await page.reload()
    // The shell comes from the service worker: the hero and Book now draw, and the app says what needs internet.
    await expect(page.getByRole('link', { name: 'Book now' })).toBeVisible()
    await expect(page.getByTestId('offline-notice')).toHaveText(OFFLINE)
    // A screen she never opened (its own lazy chunk) opens offline too, with the same message.
    await page.getByRole('link', { name: 'Services' }).click()
    await expect(page).toHaveURL(/\/menu$/)
    // The menu screen's own code ran (its data needs internet: loading or "Couldn't load"), not the app's error page.
    await expect(
      page.getByRole('status', { name: 'Loading the menu' }).or(page.getByText("Couldn't load the menu.")),
    ).toBeVisible()
    await expect(page.getByTestId('offline-notice')).toHaveText(OFFLINE)
  } finally {
    await context.setOffline(false)
  }
})
