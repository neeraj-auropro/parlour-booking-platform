// @vitest-environment node
// CX-013: the scripted check behind "installs with the parlour icon and opens full-screen with a splash screen".
// Reads the real files: the manifest, the icons it lists, index.html, the service worker and the design tokens.
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { serviceWorkerSource } from '../../sw/build.ts'

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const read = (p: string) => readFileSync(path.join(WEB, p), 'utf8')

interface Icon {
  src: string
  sizes: string
  type: string
  purpose?: string
}
interface Manifest {
  name: string
  short_name: string
  start_url: string
  scope: string
  display: string
  background_color: string
  theme_color: string
  icons: Icon[]
}

/** Width and height from a PNG's IHDR chunk. */
function pngSize(file: string): { width: number; height: number } {
  const b = readFileSync(file)
  expect(b.subarray(1, 4).toString('latin1'), `${file} is a PNG`).toBe('PNG')
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) }
}

/** A light-theme token's value from tokens.css (`--bg: #fbf7f4;`). */
const token = (name: string) =>
  new RegExp(`--${name}:\\s*(#[0-9a-f]{3,8})`, 'i').exec(read('src/styles/tokens.css'))?.[1]?.toLowerCase()

describe('installable app', () => {
  it('AC-1: the manifest makes a full-screen app with the parlour icon and a splash screen', () => {
    const m = JSON.parse(read('public/manifest.webmanifest')) as Manifest
    expect(m.name).toBeTruthy()
    expect(m.short_name.length).toBeGreaterThan(0)
    expect(m.short_name.length).toBeLessThanOrEqual(12) // fits under the icon
    expect(m.start_url).toBe('/')
    expect(m.scope).toBe('/')
    expect(m.display).toBe('standalone') // full screen, no browser bar
    expect(m).not.toHaveProperty('orientation') // tablets and landscape stay usable
    expect((m as Manifest & { id?: string }).id).toBe('/') // the app keeps its identity if start_url changes
    // The splash screen is drawn from the name, the background colour and the icon: the brand's own colours.
    expect(m.background_color.toLowerCase()).toBe(token('bg'))
    expect(m.theme_color.toLowerCase()).toBe(token('primary'))
    // Chrome needs a 192 and a 512 icon; a maskable one fills Android's round and squircle icon shapes.
    const need = [
      { sizes: '192x192', purpose: 'any' },
      { sizes: '512x512', purpose: 'any' },
      { sizes: '512x512', purpose: 'maskable' },
    ]
    for (const n of need) {
      const icon = m.icons.find((i) => i.sizes === n.sizes && (i.purpose ?? 'any') === n.purpose)
      expect(icon, `${n.sizes} ${n.purpose}`).toBeTruthy()
      expect(icon?.type).toBe('image/png')
      const file = path.join(WEB, 'public', icon?.src ?? '')
      expect(existsSync(file), file).toBe(true)
      const [w, h] = n.sizes.split('x').map(Number)
      expect(pngSize(file)).toEqual({ width: w, height: h })
    }
  })

  it('AC-1 / AC-2: index.html links the manifest and the iPhone home-screen icon and title', () => {
    const html = read('index.html')
    expect(html).toContain('<link rel="manifest" href="/manifest.webmanifest" />')
    const apple = /<link rel="apple-touch-icon" href="([^"]+)" \/>/.exec(html)?.[1]
    expect(apple).toBeTruthy()
    expect(pngSize(path.join(WEB, 'public', apple ?? ''))).toEqual({ width: 180, height: 180 })
    expect(html).toContain('<meta name="apple-mobile-web-app-capable" content="yes" />')
    expect(html).toContain('<meta name="mobile-web-app-capable" content="yes" />')
    expect(html).toMatch(/<meta name="apple-mobile-web-app-title" content="[^"]+" \/>/)
  })

  it('V-1: the build writes every built file into the service worker, so even a first visit works offline', () => {
    const template = read('sw/sw.js')
    const files = ['/assets/index-abc.js', '/assets/index-def.css', '/assets/MenuPage-123.js']
    const sw = serviceWorkerSource(template, files)
    for (const f of files) expect(sw).toContain(JSON.stringify(f))
    expect(sw).not.toContain('__PRECACHE__')
    expect(sw).not.toContain('__VERSION__')
    // A new deploy (other files) gives a new worker and a new cache name, so old files are dropped on activate.
    const next = serviceWorkerSource(template, ['/assets/index-xyz.js'])
    expect(next).not.toBe(sw)
    expect(/const VERSION = '([0-9a-f]{12})'/.exec(next)?.[1]).not.toBe(
      /const VERSION = '([0-9a-f]{12})'/.exec(sw)?.[1],
    )
    expect(serviceWorkerSource(template, [...files].reverse())).toBe(sw) // order never matters
  })

  it('V-1: the service worker never caches Firebase traffic, Firebase pages or anything but a good page as the shell', () => {
    const sw = read('sw/sw.js')
    expect(sw).toMatch(/addEventListener\('fetch'/)
    // Only this site's own GET requests are handled; Firestore, Auth and every other origin pass straight through.
    expect(sw).toMatch(/url\.origin !== self\.location\.origin/)
    expect(sw).toMatch(/request\.method !== 'GET'/)
    // Firebase's own pages (/__/auth/handler and the like) are never stored as the app.
    expect(sw).toMatch(/url\.pathname\.startsWith\('\/__\/'\)/)
    // The shell is replaced only by a complete HTML page; partial (206) or error responses are never stored.
    expect(sw).toMatch(/response\.status === 200/)
    expect(sw).toMatch(/text\/html/)
    // Cached files must match the page's own requests even when the server varies on Origin (module scripts are
    // requested with crossorigin, the precache without): without ignoreVary the app opens offline as a blank page.
    expect(sw.match(/caches\.match\(/g)?.length).toBe(sw.match(/ignoreVary: true/g)?.length)
    // It is registered from the app, in production builds only (the dev server stays uncached), and built by Vite.
    expect(read('src/main.tsx')).toMatch(
      /import\.meta\.env\.PROD[\s\S]*serviceWorker[\s\S]*register\('\/sw\.js'\)/,
    )
    expect(read('vite.config.ts')).toMatch(/serviceWorkerPlugin\(\)/)
  })
})
