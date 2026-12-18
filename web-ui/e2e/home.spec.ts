// CX-001 end to end on the emulators (seeded settings/parlour: name "Parlour", area "Sample Area, Hyderabad",
// WhatsApp +91 90000 00000, Tuesday closed, Sunday 09:00–14:00, break 13:30–14:30).
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { DOCS } from './support'

async function seesTheHomePage(page: Page) {
  await expect(page.getByRole('heading', { level: 1, name: 'Parlour' })).toBeVisible()
  const hero = page.getByRole('region', { name: 'Beauty care, by appointment' })
  await expect(hero.getByRole('img', { name: /illustration/i })).toBeVisible()
  await expect(hero.getByRole('link', { name: 'Book now' })).toBeVisible()
  const hours = page.getByRole('region', { name: 'Hours' })
  await expect(hours).toContainText('Monday10:00 AM – 8:00 PM')
  await expect(hours).toContainText('TuesdayClosed')
  await expect(hours).toContainText('Sunday9:00 AM – 2:00 PM')
  await expect(page.getByRole('region', { name: 'Location' })).toContainText('Sample Area, Hyderabad')
  await expect(page.getByRole('link', { name: 'Call the parlour' })).toHaveAttribute(
    'href',
    'tel:+919000000000',
  )
  await expect(page.getByRole('link', { name: 'Chat on WhatsApp' })).toHaveAttribute(
    'href',
    'https://wa.me/919000000000',
  )
}

test('AC-1: shows the parlour name, hero image, Book now, timings, location and call buttons', async ({
  page,
}) => {
  const problems: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') problems.push(m.text())
  })
  await page.goto('/')
  await seesTheHomePage(page)
  // Nothing scrolls sideways at phone width.
  expect(await page.evaluate<boolean>('document.documentElement.scrollWidth <= window.innerWidth')).toBe(true)
  await page.getByRole('link', { name: 'Book now' }).click()
  await expect(page).toHaveURL(/\/menu$/)
  expect(problems).toEqual([])
})

test('V-1: skeletons show while the parlour details load; the page is never blank', async ({ page }) => {
  // Records whether the page ever showed its main area without Book now (a blank or half-drawn first paint).
  await page.addInitScript(`
    window.blankSeen = false
    new MutationObserver(() => {
      const main = document.querySelector('main')
      if (main && !Array.from(main.querySelectorAll('a')).some((a) => a.textContent === 'Book now'))
        window.blankSeen = true
    }).observe(document, { childList: true, subtree: true })
  `)
  let release: () => void = () => undefined
  const held = new Promise<void>((r) => {
    release = r
  })
  await page.route('**/documents/settings/parlour?*', async (route) => {
    await held
    await route.continue()
  })
  await page.goto('/')
  await expect(page.getByRole('link', { name: 'Book now' })).toBeVisible()
  await expect(page.getByRole('status', { name: /Loading/ }).first()).toBeVisible()
  await expect(page.getByRole('link', { name: 'Call the parlour' })).toHaveCount(0)
  release()
  await seesTheHomePage(page)
  await expect(page.getByRole('status', { name: /Loading/ })).toHaveCount(0)
  expect(await page.evaluate<boolean>('window.blankSeen')).toBe(false)
})

// ---- AC-1: "usable within 2 seconds on a mid-range phone over 4G" ----
// Measured on the production build (the Vite dev server serves hundreds of unbundled files, so it says
// nothing about what phones download). Lighthouse's mobile profile: CPU 4x slower than this machine,
// 150 ms round trips, 1.6 Mbit/s down, 750 kbit/s up. The build points at a made-up project; its one
// Firestore REST read is answered from the emulator after 450 ms (a new HTTPS origin: DNS, TCP, TLS and
// the request at 150 ms per round trip), since route-answered requests skip the network emulation.
const SPEED_PORT = 5175
const SPEED_PROJECT = 'cx001-speed'
let preview: ChildProcess | undefined
let outDir = ''

test.describe('speed', () => {
  test.beforeAll(async ({ browserName }) => {
    if (browserName !== 'chromium') return
    test.setTimeout(180_000)
    outDir = mkdtempSync(path.join(tmpdir(), 'cx001-speed-'))
    const vite = path.join('node_modules', 'vite', 'bin', 'vite.js')
    const env = {
      ...process.env,
      VITE_USE_EMULATORS: 'false',
      VITE_FIREBASE_API_KEY: 'speed-key',
      VITE_FIREBASE_PROJECT_ID: SPEED_PROJECT,
      VITE_FIREBASE_AUTH_DOMAIN: `${SPEED_PROJECT}.firebaseapp.com`,
      VITE_FIREBASE_APP_ID: 'speed-app',
      NODE_ENV: 'production',
    }
    const built = spawnSync(
      process.execPath,
      [vite, 'build', '--outDir', outDir, '--emptyOutDir', '--logLevel', 'error'],
      {
        env,
        encoding: 'utf8',
      },
    )
    expect(built.status, `${built.stdout}\n${built.stderr}`).toBe(0)
    expect(existsSync(path.join(outDir, 'index.html'))).toBe(true)
    expect(readFileSync(path.join(outDir, 'index.html'), 'utf8')).toContain('<div id="root">')
    preview = spawn(
      process.execPath,
      [
        vite,
        'preview',
        '--outDir',
        outDir,
        '--port',
        String(SPEED_PORT),
        '--strictPort',
        '--host',
        '127.0.0.1',
      ],
      { env, stdio: 'ignore' },
    )
    await expect
      .poll(
        async () => {
          try {
            return (await fetch(`http://127.0.0.1:${String(SPEED_PORT)}/`)).ok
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

  test('AC-1: usable within 2 seconds on a mid-range phone over 4G', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'network and CPU throttling need Chrome DevTools (Android project)')
    await page.route(`https://firestore.googleapis.com/v1/projects/${SPEED_PROJECT}/**`, async (route) => {
      await new Promise((r) => setTimeout(r, 450))
      const res = await fetch(`${DOCS}/settings/parlour`)
      await route.fulfill({
        status: res.status,
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*' },
        body: await res.text(),
      })
    })
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Network.enable')
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true })
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 150,
      downloadThroughput: (1.6 * 1024 * 1024) / 8,
      uploadThroughput: (750 * 1024) / 8,
    })
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })

    await page.goto(`http://127.0.0.1:${String(SPEED_PORT)}/`, { waitUntil: 'commit' })
    // The moment (ms after navigation start) the whole AC-1 content is on screen and Book now can be tapped.
    const usableAt = await page.waitForFunction(
      `(() => {
        const links = Array.from(document.querySelectorAll('a'))
        const ready =
          links.some((a) => a.textContent === 'Book now') &&
          document.querySelector('h1')?.textContent === 'Parlour' &&
          links.some((a) => (a.getAttribute('href') ?? '').startsWith('tel:')) &&
          document.body.textContent.includes('10:00 AM – 8:00 PM') &&
          document.body.textContent.includes('Sample Area, Hyderabad') &&
          document.querySelector('svg[role="img"]') !== null
        return ready ? performance.now() : false
      })()`,
      undefined,
      { polling: 'raf', timeout: 15_000 },
    )
    const ms = (await usableAt.jsonValue()) as number
    test.info().annotations.push({ type: 'usable after', description: `${String(Math.round(ms))} ms` })
    console.log(`CX-001 home usable after ${String(Math.round(ms))} ms (4G, CPU x4)`)
    expect(ms).toBeLessThanOrEqual(2000)
    await seesTheHomePage(page)
  })
})
