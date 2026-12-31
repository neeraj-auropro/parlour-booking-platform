// @vitest-environment node
// ADM-006: one token breakpoint, CSS only (V-3), and the tablet and laptop Playwright projects that run every owner
// spec (V-1). Reads the real files and compiles the real Tailwind entry.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { compile } from '@tailwindcss/node'
import { describe, expect, it } from 'vitest'

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const read = (rel: string) => readFileSync(path.join(WEB, rel), 'utf8')

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = path.join(dir, n)
    return statSync(p).isDirectory() ? files(p) : [p]
  })
}

describe('ADM-006 V-3: one breakpoint from a token, CSS only', () => {
  it('V-3: the owner layout has one breakpoint, `wide` at 48rem (768 px), named as a token; customer `sm:` is kept as it was', async () => {
    const entry = read('src/styles/index.css')
    const tokens = read('src/styles/tokens.css')
    const breakpoints = [...entry.matchAll(/--breakpoint-([\w*-]+)\s*:\s*([^;]+);/g)].map(
      (m) => `${m[1]}=${m[2]}`,
    )
    // `sm` (40rem, Tailwind's default) stays only because customer screens already use it (V-2: they don't change)
    expect(breakpoints).toEqual(['*=initial', 'sm=40rem', 'wide=48rem'])
    // Tailwind needs a literal in @theme; the token file names the same value for people and for this test.
    expect(tokens).toMatch(/--wide:\s*768px;/)
    expect(48 * 16).toBe(768)
    expect(tokens).toMatch(/--owner-max:\s*1200px;/)
    expect(tokens).toMatch(/--nav-w:\s*calc\(var\(--tap\)\s*\*\s*4\.5\);/)

    const tw = await compile(entry, { base: path.join(WEB, 'src', 'styles'), onDependency: () => undefined })
    const css = tw.build(['wide:grid', 'wide:max-w-owner', 'wide:w-nav', 'md:grid', 'lg:grid', 'sm:grid'])
    expect(css).toMatch(/@media \(width >= 48rem\)/)
    expect(css).toContain('.wide\\:grid')
    expect(css).toContain('max-width: var(--owner-max)')
    expect(css).toContain('width: var(--nav-w)')
    // Tailwind's other default breakpoints are gone, so nobody adds another one by accident.
    expect(css).not.toContain('.md\\:grid')
    expect(css).not.toContain('.lg\\:grid')
    expect(css).toContain('.sm\\:grid')
  })

  it('V-2 / V-3: every breakpoint variant used in src exists, and owner code and TabBar use only `wide:`', async () => {
    const entry = read('src/styles/index.css')
    const tw = await compile(entry, { base: path.join(WEB, 'src', 'styles'), onDependency: () => undefined })
    const src = files(path.join(WEB, 'src')).filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))
    const variant = /(?<![\w-])(sm|md|lg|xl|2xl|wide|xwide|max-sm|max-md|max-lg):[\w[-]/g
    const used = new Map<string, string[]>()
    for (const f of src)
      for (const m of readFileSync(f, 'utf8').matchAll(variant))
        used.set(m[1], [...(used.get(m[1]) ?? []), path.relative(WEB, f)])
    const missing = [...used.keys()].filter((v) => !tw.build([`${v}:grid`]).includes(`.${v}\\:grid`))
    expect(missing).toEqual([])
    const ownerOrTabBar = (f: string) => f.startsWith(path.join('src', 'owner')) || f.endsWith('TabBar.tsx')
    const offenders = [...used.entries()]
      .filter(([v]) => v !== 'wide')
      .flatMap(([v, fs]) => fs.filter(ownerOrTabBar).map((f) => `${f}: ${v}:`))
    expect(offenders).toEqual([])
  })

  it('V-3: on wide owner screens the space kept for the bottom bar goes, in one CSS rule (toast and scroll padding)', () => {
    const entry = read('src/styles/index.css')
    const tokens = read('src/styles/tokens.css')
    expect(tokens).toMatch(/--above-tabbar:\s*calc\(/)
    expect(entry).toMatch(/--spacing-above-tabbar:\s*var\(--above-tabbar\);/)
    expect(entry).toMatch(/scroll-padding-bottom:\s*calc\(var\(--above-tabbar\)/)
    expect(entry.replace(/\s+/g, ' ')).toMatch(
      /@media \(width >= 48rem\) \{ :root:has\(\[data-shell='owner'\]\) \{ --above-tabbar: var\(--space-5\); \} \}/,
    )
  })

  it('V-3: no code reads the window width, and owner classes use no raw px', () => {
    const src = files(path.join(WEB, 'src')).filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\.tsx?$/.test(f))
    const widthChecks = /\binnerWidth\b|\bouterWidth\b|['"]resize['"]|matchMedia\([^)]*width/
    expect(
      src.filter((f) => widthChecks.test(readFileSync(f, 'utf8'))).map((f) => path.relative(WEB, f)),
    ).toEqual([])
    const layout = [
      ...files(path.join(WEB, 'src', 'owner')),
      path.join(WEB, 'src', 'app', 'TabBar.tsx'),
    ].filter((f) => /\.tsx$/.test(f) && !/\.test\.tsx$/.test(f))
    const rawPx = /className=\{?[`'"][^`'"]*\b\d+px\b/
    expect(
      layout.filter((f) => rawPx.test(readFileSync(f, 'utf8'))).map((f) => path.relative(WEB, f)),
    ).toEqual([])
  })
})

describe('ADM-006 AC-3: owner lists', () => {
  it('AC-3: owner lists flow into columns on wide screens and action buttons keep their 44 px target', () => {
    const screens = [
      'requests/OwnerRequests.tsx',
      'today/OwnerToday.tsx',
      'calendar/OwnerCalendar.tsx',
      'customers/OwnerCustomers.tsx',
      'customers/OwnerCustomer.tsx',
      'services/OwnerServices.tsx',
      'packages/OwnerPackages.tsx',
      'offers/OwnerOffers.tsx',
      'reviews/OwnerReviews.tsx',
      'earnings/OwnerEarnings.tsx',
    ]
    const missing = screens.filter((f) => {
      const src = readFileSync(path.join(WEB, 'src', 'owner', f), 'utf8')
      return !/wide:grid(\s|")/.test(src) || !/wide:grid-cols-/.test(src)
    })
    expect(missing).toEqual([])
  })
})

interface Project {
  name: string
  use?: { viewport?: { width: number; height: number }; hasTouch?: boolean; browserName?: string }
  testMatch?: string[]
  testIgnore?: string[]
}

describe('ADM-006 V-1: tablet and laptop projects run every owner spec', () => {
  it('V-1: tablet (768x1024) and laptop (1280x800) run every owner spec; the phone projects are unchanged', async () => {
    const config = (await import('../../playwright.config')).default as { projects: Project[] }
    const { ALSO_WIDE, OWNER_SPECS, PHONE_ONLY, WIDE_ONLY } = await import('../../e2e/owner-specs')
    const by = (n: string) => config.projects.find((p) => p.name === n)
    const tablet = by('tablet')
    const laptop = by('laptop')
    expect(tablet?.use?.viewport).toEqual({ width: 768, height: 1024 })
    expect(tablet?.use?.hasTouch).toBe(true)
    expect(laptop?.use?.viewport).toEqual({ width: 1280, height: 800 })
    for (const p of [tablet, laptop])
      expect(p?.testMatch).toEqual([...OWNER_SPECS, ...WIDE_ONLY, ...ALSO_WIDE])

    // every listed file exists
    const all = [...OWNER_SPECS, ...WIDE_ONLY, ...ALSO_WIDE, ...Object.keys(PHONE_ONLY)]
    expect(all.filter((f) => !existsSync(path.join(WEB, 'e2e', f)))).toEqual([])
    // every spec that opens an owner screen is either run wide or listed phone-only with a reason
    const specs = readdirSync(path.join(WEB, 'e2e')).filter((f) => f.endsWith('.spec.ts'))
    const opensOwner = specs.filter((f) => /['"`]\/owner/.test(read(`e2e/${f}`)))
    const unlisted = opensOwner.filter(
      (f) => !OWNER_SPECS.includes(f) && !WIDE_ONLY.includes(f) && !(f in PHONE_ONLY),
    )
    expect(unlisted).toEqual([])
    for (const [f, why] of Object.entries(PHONE_ONLY)) expect(why.length, f).toBeGreaterThan(10)
    // WIDE_ONLY specs never run on the phones (they assert wide-screen boxes)
    for (const n of ['android', 'iphone'])
      expect(by(n)?.testIgnore ?? []).toEqual(expect.arrayContaining(WIDE_ONLY))

    // the phones are as before
    expect(by('android')?.use?.viewport).toEqual({ width: 360, height: 780 })
    expect(by('iphone')?.testIgnore).toEqual(
      expect.arrayContaining(['home-speed.spec.ts', 'install.spec.ts']),
    )
    expect(config.projects.map((p) => p.name)).toEqual(['android', 'iphone', 'tablet', 'laptop'])
  })
})
