// @vitest-environment node
// FND-003: design tokens. Reads the real files (tokens, Tailwind entry, prototype, source tree)
// and the real production build, so a token that is missing, drifted, unreadable or bypassed fails.
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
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

function themes() {
  const css = read('src/styles/tokens.css').replace(/'/g, '"') // Prettier may use either quote
  const light = block(css, ':root {')
  const media = css.indexOf('prefers-color-scheme: dark')
  const darkAuto = block(css, ':root:not([data-theme="light"])', media)
  const darkForced = block(css, ':root[data-theme="dark"]')
  return { css, light, darkAuto, darkForced }
}

function luminance(hex: string) {
  const h = hex.length === 4 ? hex.replace(/[0-9a-f]/gi, (c) => c + c).slice(1) : hex.slice(1)
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(h.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export function contrast(a: string, b: string) {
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
  it('AC-1: every colour token is defined for light and dark, and Tailwind exposes only token colours', () => {
    const { light, darkAuto, darkForced } = themes()
    const names = Object.keys(colours(light)).sort()
    expect(names.length).toBeGreaterThanOrEqual(15)
    expect(Object.keys(colours(darkAuto)).sort()).toEqual(names)
    expect(Object.keys(colours(darkForced)).sort()).toEqual(names)
    expect(darkForced).toEqual(darkAuto)

    for (const n of [
      'font-display',
      'font-body',
      'radius',
      'radius-pill',
      'space-4',
      'shadow',
      'motion',
      'tap',
    ])
      expect(light[n], `--${n}`).toBeTruthy()

    const entry = read('src/styles/index.css')
    expect(entry).toMatch(/@theme inline\s*{[^}]*--color-\*:\s*initial;/)
    for (const n of names) expect(entry, `--color-${n}`).toContain(`--color-${n}: var(--${n});`)

    const proto = colours(block(read('../mocks/personas-prototype.html'), ':root {'))
    expect(Object.keys(proto).length).toBeGreaterThan(0)
    for (const [n, v] of Object.entries(proto))
      expect((light[n] ?? '').toLowerCase(), `--${n} vs prototype`).toBe((v ?? '').toLowerCase())
  })

  it('AC-1: the built CSS has no default Tailwind palette and switches colours in dark mode', () => {
    const out = mkdtempSync(path.join(tmpdir(), 'fnd003-build-'))
    try {
      const vite = path.join(WEB, 'node_modules', 'vite', 'bin', 'vite.js')
      const r = spawnSync(
        process.execPath,
        [vite, 'build', '--outDir', out, '--emptyOutDir', '--logLevel', 'error'],
        {
          cwd: WEB,
          encoding: 'utf8',
        },
      )
      expect(r.status, `${r.stdout}\n${r.stderr}`).toBe(0)
      const css = files(out)
        .filter((f) => f.endsWith('.css'))
        .map((f) => readFileSync(f, 'utf8'))
        .join('\n')
      expect(css).toMatch(/\.bg-bg\b/)
      expect(css).toMatch(/\.text-ink\b/)
      expect(css).toMatch(/prefers-color-scheme:\s*dark/)
      expect(css).not.toMatch(/--color-(red|blue|gray|slate|zinc|neutral|rose|pink)-\d{2,3}/)
    } finally {
      rmSync(out, { recursive: true, force: true })
    }
  }, 60_000)

  it('V-1: no raw colour values outside the token file', () => {
    const offenders: string[] = []
    for (const f of files(path.join(WEB, 'src'))) {
      if (!/\.(ts|tsx|css)$/.test(f) || f.endsWith(path.join('styles', 'tokens.css'))) continue
      const text = readFileSync(f, 'utf8')
      const hit = /#[0-9a-f]{3,8}\b|\b(rgba?|hsla?|oklch|oklab|lab|lch)\(/i.exec(text)
      if (hit) offenders.push(`${path.relative(WEB, f)}: ${hit[0]}`)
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
      ['primary', 'bg'],
      ['primary', 'surface'],
      ['primary-ink', 'primary'],
      ['primary', 'primary-soft'],
      ['success', 'success-soft'],
      ['warning', 'warning-soft'],
      ['danger', 'danger-soft'],
      ['info', 'info-soft'],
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
})
