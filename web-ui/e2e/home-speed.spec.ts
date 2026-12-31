// CX-001 AC-1 speed, on the Android project only (playwright.config.ts): network and CPU throttling need
// Chrome DevTools, which WebKit (the iPhone project) does not have. Phones that matter here are mid-range Android.
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { expect, test } from '@playwright/test'
import { ports } from '../scripts/ports.mjs'
import { DOCS, seesTheHomePage } from './support'

// ---- AC-1: "usable within 2 seconds on a mid-range phone over 4G" ----
// Measured on the production build (the Vite dev server serves hundreds of unbundled files, so it says
// nothing about what phones download). Lighthouse's mobile profile: CPU 4x slower than this machine,
// 150 ms round trips, 1.6 Mbit/s down, 750 kbit/s up. The build points at a made-up project; its one
// Firestore REST read is answered from the emulator after 450 ms (a new HTTPS origin: DNS, TCP, TLS and
// the request at 150 ms per round trip), since route-answered requests skip the network emulation.
const SPEED_PORT = ports().speed // 5175 unless PARLOUR_PORT_BASE moves it
const SPEED_PROJECT = 'cx001-speed'
let preview: ChildProcess | undefined
let outDir = ''

test.describe('speed', () => {
  test.beforeAll(async () => {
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

  test('AC-1: usable within 2 seconds on a mid-range phone over 4G', async ({ page }) => {
    const DB = `https://firestore.googleapis.com/v1/projects/${SPEED_PROJECT}/databases/(default)/documents`
    // Exactly the requests the app must make, each answered from the emulator: GET settings/parlour (CX-001), and
    // POST :runQuery for today's blocks (CX-003), the offers still running (CX-004) and the approved reviews (CX-008). Anything else is a 404,
    // so a typo in index.html or homeData.ts fails here. A query's JSON body needs a CORS preflight first: answered
    // after the same 450 ms, so each query costs two round trips here (conservative; real browsers keep the
    // connection). Queries share one URL, so each is told apart by the collection it reads.
    const EXPECTED: Record<string, { to: string; method: string }> = {
      [`${DB}/settings/parlour?key=speed-key`]: { to: `${DOCS}/settings/parlour`, method: 'GET' },
      [`${DB}:runQuery?key=speed-key`]: { to: `${DOCS}:runQuery`, method: 'POST' },
    }
    const CORS = {
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET, POST',
      'access-control-allow-headers': 'content-type',
    }
    const asked: string[] = []
    await page.route('https://firestore.googleapis.com/**', async (route) => {
      const req = route.request()
      await new Promise((r) => setTimeout(r, 450))
      if (req.method() === 'OPTIONS') {
        await route.fulfill({ status: 204, headers: CORS })
        return
      }
      const body = req.postData()
      const from = body
        ? (JSON.parse(body) as { structuredQuery?: { from?: { collectionId?: string }[] } }).structuredQuery
            ?.from?.[0]?.collectionId
        : undefined
      asked.push(`${req.method()} ${req.url()}${from ? ` ${from}` : ''}`)
      const target = EXPECTED[req.url()] as { to: string; method: string } | undefined
      const res =
        target && target.method === req.method()
          ? await fetch(target.to, {
              method: target.method,
              headers: { 'content-type': 'application/json' },
              body: req.postData() ?? undefined,
            })
          : new Response('{}', { status: 404 })
      await route.fulfill({
        status: res.status,
        contentType: 'application/json',
        headers: CORS,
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

    // LNG-001 V-5: an English page never downloads the Telugu font (unicode-range)
    const telugu: string[] = []
    page.on('request', (r) => {
      if (r.url().includes('noto-sans-telugu')) telugu.push(r.url())
    })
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
          /Open now|Opens at|Closed today/.test(document.body.textContent) &&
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
    // Each read once, started by index.html and taken by the page — not a second time.
    expect(asked.sort()).toEqual(
      [
        `GET ${DB}/settings/parlour?key=speed-key`,
        `POST ${DB}:runQuery?key=speed-key blocks`,
        `POST ${DB}:runQuery?key=speed-key offers`,
        `POST ${DB}:runQuery?key=speed-key reviews`,
      ].sort(),
    )
    expect(telugu).toEqual([])
  })
})
