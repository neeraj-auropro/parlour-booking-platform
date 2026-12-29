// @vitest-environment node
// Go-live review P2: the parlour's name and colours live in one file, web-ui/branding.json. scripts/branding.mjs
// writes them into index.html, the manifest and the icon before every build; the colours are the design tokens'.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  brandHtml,
  brandIcon,
  brandManifest,
  checkBranding,
  FILES,
  readBranding,
  type Branding,
} from '../../scripts/branding.mjs'

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const read = (rel: string) => readFileSync(path.join(WEB, rel), 'utf8')

/** A light-theme token's value from tokens.css (`--bg: #fbf7f4;`), from the first block that declares it. */
const token = (name: string) =>
  new RegExp(`--${name}:\\s*(#[0-9a-f]{6});`, 'i').exec(read('src/styles/tokens.css'))?.[1].toLowerCase()

const OTHER: Branding = {
  name: 'Rose Beauty Studio',
  shortName: 'Rose',
  themeColor: '#123456',
  backgroundColor: '#fefefe',
  iconFrom: '#111111',
  iconTo: '#222222',
  iconCentre: '#333333',
}

describe('branding in one file (go-live P2)', () => {
  it('the colours in branding.json are the design tokens (tokens.css stays the source, C-002)', () => {
    const b = readBranding()
    expect(b.themeColor).toBe(token('primary'))
    expect(b.backgroundColor).toBe(token('bg'))
    expect(b.iconFrom).toBe(token('hero-from'))
    expect(b.iconTo).toBe(token('hero-to'))
  })

  it("the manifest's colours equal tokens.css", () => {
    const m = JSON.parse(read('public/manifest.webmanifest')) as Record<string, string>
    expect(m.theme_color).toBe(token('primary'))
    expect(m.background_color).toBe(token('bg'))
  })

  it.each(FILES.map(([rel]) => rel))('%s already says what branding.json says', (rel) => {
    const [, brand] = FILES.find(([r]) => r === rel) ?? []
    const now = read(rel)
    expect(brand?.(now, readBranding())).toBe(now)
  })

  it('a new name and colours reach the tab title, the iPhone title, the manifest and the icon', () => {
    const html = brandHtml(read('index.html'), OTHER)
    expect(html).toContain('<title>Rose Beauty Studio</title>')
    expect(html).toContain('<meta name="apple-mobile-web-app-title" content="Rose" />')
    expect(html).not.toContain('>Parlour<')

    const m = JSON.parse(brandManifest(read('public/manifest.webmanifest'), OTHER)) as Record<string, unknown>
    expect(m).toMatchObject({
      name: 'Rose Beauty Studio',
      short_name: 'Rose',
      theme_color: '#123456',
      background_color: '#fefefe',
      start_url: '/', // everything else is kept
    })
    expect(m.icons).toEqual(
      (JSON.parse(read('public/manifest.webmanifest')) as Record<string, unknown>).icons,
    )

    const svg = brandIcon(read('scripts/icon.svg'), OTHER)
    expect(svg).toContain('<stop offset="0" stop-color="#111111"/>')
    expect(svg).toContain('<stop offset="1" stop-color="#222222"/>')
    expect(svg).toContain('<circle r="13" fill="#333333"/>')
  })

  it.each([
    ['an empty name', { ...OTHER, name: ' ' }],
    ['a short name too long for under the icon', { ...OTHER, shortName: 'Rose Beauty Studio' }],
    ['markup in the name', { ...OTHER, name: 'A <b>B</b>' }],
    ['a colour that is not #rrggbb', { ...OTHER, themeColor: 'rose' }],
    ['an icon colour that is not #rrggbb', { ...OTHER, iconCentre: 'gold' }],
    ['spaces at the ends of the name', { ...OTHER, name: ' Rose ' }],
    ['% (Vite would read %…% in index.html)', { ...OTHER, name: 'Rose %DEV%' }],
  ])('refuses %s, so the build stops', (_what, b) => {
    expect(() => checkBranding(b)).toThrow(/branding\.json/)
  })

  it('with a real logo (no icon colours in branding.json) the icon is left as it is', () => {
    const logo = '<svg viewBox="0 0 512 512"><rect fill="#abcdef"/></svg>'
    const { iconFrom, iconTo, iconCentre, ...noIcon } = OTHER
    expect([iconFrom, iconTo, iconCentre]).toHaveLength(3)
    expect(brandIcon(logo, checkBranding(noIcon))).toBe(logo)
    expect(() => brandIcon(logo, OTHER)).toThrow(/a new logo: remove iconFrom from branding\.json/)
  })

  it('a Telugu short name counts visible characters, not code units (C-078)', () => {
    const telugu = 'బ్యూటీ పార్లర్' // "Beauty Parlour": 14 code units, 6 characters as it reads
    expect(telugu.length).toBeGreaterThan(12)
    expect(checkBranding({ ...OTHER, shortName: telugu }).shortName).toBe(telugu)
  })

  it('a file whose title line was removed stops the build instead of being left unbranded', () => {
    expect(() => brandHtml('<html></html>', OTHER)).toThrow(/not found exactly once/)
  })

  it('npm runs it before every dev and build', () => {
    const { scripts } = JSON.parse(read('package.json')) as { scripts: Record<string, string> }
    expect(scripts.prebuild).toBe('node scripts/branding.mjs')
    expect(scripts.predev).toBe('node scripts/branding.mjs')
  })
})
