// @vitest-environment node
// FND-003: design tokens. Reads the real files (tokens, Tailwind entry, prototype, source tree)
// and compiles the real Tailwind entry, so a token that is missing, drifted, unreadable or
// bypassed fails.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { compile } from '@tailwindcss/node'
import { describe, expect, it } from 'vitest'

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const read = (rel: string) => readFileSync(path.join(WEB, rel), 'utf8')
const HEX = /^#[0-9a-f]{3}([0-9a-f]{3})?$/i

type Vars = Partial<Record<string, string>>

// Custom properties declared inside the first `{ … }` that follows `selector` (from `from` on).
function block(css: string, selector: string, from = 0): Vars {
  const at = css.indexOf(selector, from)
  if (at < 0) return {}
  const open = css.indexOf('{', at)
  const close = css.indexOf('}', open)
  const vars: Vars = {}
  for (const m of css.slice(open + 1, close).matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)) vars[m[1]] = m[2].trim()
  return vars
}

const colours = (v: Vars) => Object.fromEntries(Object.entries(v).filter(([, val]) => HEX.test(val ?? '')))
// Same value regardless of formatting: Prettier adds spaces and leading zeros.
const norm = (v = '') =>
  v
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/(^|[^\d])0\./g, '$1.')

function themes() {
  const css = read('src/styles/tokens.css').replace(/'/g, '"') // Prettier may use either quote
  const light = block(css, ':root {')
  const media = css.indexOf('prefers-color-scheme: dark')
  const darkAuto = block(css, ':root:not([data-theme="light"])', media)
  const darkForced = block(css, ':root[data-theme="dark"]')
  return { light, darkAuto, darkForced }
}

function luminance(hex: string) {
  const h = hex.length === 4 ? hex.replace(/[0-9a-f]/gi, (c) => c + c).slice(1) : hex.slice(1)
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(h.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
function contrast(a: string, b: string) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name)
    return statSync(full).isDirectory() ? files(full) : [full]
  })
}

describe('design tokens', () => {
  it('AC-1: every token is defined for light and dark and matches the prototype', () => {
    const { light, darkAuto, darkForced } = themes()
    const names = Object.keys(colours(light)).sort()
    expect(names.length).toBeGreaterThanOrEqual(15)
    const themed = [...names, 'shadow'].sort()
    expect(Object.keys(darkAuto).sort()).toEqual(themed)
    expect(darkForced).toEqual(darkAuto)

    const proto = read('../mocks/personas-prototype.html')
    const protoLight = block(proto, ':root {')
    const protoDark = block(proto, ':root[data-theme="dark"]')
    expect(Object.keys(protoLight).length).toBeGreaterThan(20)
    for (const [n, v] of Object.entries(protoLight)) {
      if (n.startsWith('font-')) continue // self-hosted families are named "… Variable"
      expect(norm(light[n]), `--${n} vs prototype`).toBe(norm(v))
    }
    for (const [n, v] of Object.entries(protoDark))
      expect(norm(darkAuto[n]), `dark --${n} vs prototype`).toBe(norm(v))

    const entry = read('src/styles/index.css')
    for (const n of names) expect(entry, `--color-${n}`).toContain(`--color-${n}: var(--${n});`)
  })

  it('AC-1: Tailwind generates token utilities only — no default colours, spacing, sizes, radii, shadows or fonts', async () => {
    const dir = path.join(WEB, 'src', 'styles')
    const tw = await compile(read('src/styles/index.css'), { base: dir, onDependency: () => undefined })
    const generated = (k: string) => {
      const sel = '.' + k.replace(/[[\]#:()/.]/g, (m) => '\\' + m)
      return tw.build([k]).includes(`${sel} {`)
    }
    const forbidden = [
      'bg-red-500',
      'text-white',
      'p-7',
      'm-8',
      'text-3xl',
      'rounded-xl',
      'shadow-lg',
      'font-sans',
    ]
    const allowed = [
      'bg-primary',
      'text-ink',
      'p-4',
      'gap-2',
      'min-h-tap',
      'text-display',
      'rounded-card',
      'shadow-card',
    ]
    expect(forbidden.filter(generated)).toEqual([])
    expect(allowed.filter((k) => !generated(k))).toEqual([])
  })

  it('V-1: no raw colours, named colours or non-token arbitrary values outside the token file', () => {
    const rules: [string, RegExp][] = [
      ['hex colour', /(^|[^\w&/])#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})\b/i],
      ['colour function', /\b(rgba?|hsla?|oklch|oklab|lab|lch|hwb|color-mix)\(/i],
      ['arbitrary value', /\b[\w-]+-\[(?!var\(--)[^\]]+\]/],
      [
        'named colour',
        /\b(color|background(-color)?|fill|stroke|border(-color)?|outline(-color)?)\s*[:=]\s*['"{]?\s*['"]?(white|black|red|blue|green|gray|grey|pink|purple|orange|yellow|brown)\b/i,
      ],
    ]
    const scan = [...files(path.join(WEB, 'src')), path.join(WEB, 'index.html')].filter(
      (f) => /\.(ts|tsx|js|jsx|css|html|svg)$/.test(f) && !f.endsWith(path.join('styles', 'tokens.css')),
    )
    const offenders: string[] = []
    for (const f of scan) {
      const text = readFileSync(f, 'utf8')
      for (const [what, re] of rules) {
        const hit = re.exec(text)
        if (hit) offenders.push(`${path.relative(WEB, f)}: ${what} "${hit[0].trim()}"`)
      }
    }
    expect(offenders).toEqual([])
  })

  it('V-2: text and background token pairs meet WCAG AA in light and dark', () => {
    const { light, darkAuto } = themes()
    const pairs: [string, string][] = [
      ['ink', 'bg'],
      ['ink', 'surface'],
      ['ink', 'surface-2'],
      ['muted', 'bg'],
      ['muted', 'surface'],
      ['muted', 'surface-2'],
      ['primary', 'bg'],
      ['primary', 'surface'],
      ['primary-ink', 'primary'],
      ['primary', 'primary-soft'],
      ['success', 'success-soft'],
      ['success', 'surface'],
      ['warning', 'warning-soft'],
      ['warning', 'surface'],
      ['danger', 'danger-soft'],
      ['danger', 'surface'],
      ['info', 'info-soft'],
      ['info', 'surface'],
      // CX-001 hero: white text on both ends of the gradient; Book now is hero-from on white
      ['on-hero', 'hero-from'],
      ['on-hero', 'hero-to'],
      ['hero-from', 'on-hero'],
    ]
    const failing: string[] = []
    for (const [theme, v] of [
      ['light', light],
      ['dark', darkAuto],
    ] as const) {
      for (const [fg, bg] of pairs) {
        expect(HEX.test(v[fg] ?? '') && HEX.test(v[bg] ?? ''), `${theme} ${fg}/${bg} defined`).toBe(true)
        const ratio = contrast(v[fg] ?? '', v[bg] ?? '')
        if (ratio < 4.5) failing.push(`${theme} ${fg} on ${bg}: ${ratio.toFixed(2)}`)
      }
    }
    expect(failing).toEqual([])
  })

  it('V-2: the accent colour is decoration only and never used for text', () => {
    const uses = files(path.join(WEB, 'src'))
      .filter((f) => /\.(tsx?|css)$/.test(f))
      .filter((f) => /\btext-accent\b|color:\s*var\(--accent\)/.test(readFileSync(f, 'utf8')))
    expect(uses.map((f) => path.relative(WEB, f))).toEqual([])
  })
})
