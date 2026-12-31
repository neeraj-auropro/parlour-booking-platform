// @vitest-environment node
// LNG-001 V-5: Telugu text has a font that is ours (₹0, no Google request), loaded only when Telugu is on the page.
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const read = (rel: string) => readFileSync(path.join(WEB, rel), 'utf8')
const styles = readdirSync(path.join(WEB, 'src/styles')).filter((f) => f.endsWith('.css'))
const css = styles.map((f) => read(`src/styles/${f}`)).join('\n')
const faces = [...css.matchAll(/@font-face\s*{[^}]*}/g)].map((m) => m[0])
const telugu = faces.filter((f) => /Noto Sans Telugu/.test(f))

describe('Telugu font (LNG-001 V-5)', () => {
  it('V-5: exactly one Telugu @font-face, limited to the Telugu block, from the Telugu subset file', () => {
    expect(telugu).toHaveLength(1)
    const face = telugu[0]
    expect(face).toMatch(/unicode-range:[^;]*U\+0C00-0C7F/i)
    expect(face).toMatch(/noto-sans-telugu-telugu-wght-normal\.woff2/)
    expect(face).toMatch(/font-display:\s*swap/)
    // nothing an English page may hold (emoji joiners, zero-width spaces, dotted circle) pulls the font in
    expect(face).not.toMatch(/U\+(0|D|20|A0|200B|25CC)(?![0-9A-F])/i)
  })

  it("V-5: the package's own CSS (every subset) is never imported anywhere", () => {
    const sources = [css, read('src/main.tsx')].join('\n')
    expect(sources).not.toMatch(
      /@fontsource-variable\/noto-sans-telugu['"/]?\s*(;|['"]\s*;|\/index\.css|\/wght\.css)/,
    )
    expect(sources).not.toMatch(/import\s+['"]@fontsource-variable\/noto-sans-telugu/)
  })

  it('V-5: the body and display font stacks fall back to Noto Sans Telugu before the system fonts', () => {
    for (const token of ['--font-body', '--font-display']) {
      const m = new RegExp(`${token}:\\s*([^;]+);`).exec(read('src/styles/tokens.css'))
      expect(m?.[1]).toMatch(/'Noto Sans Telugu Variable'/)
      const stack = m?.[1] ?? ''
      const generic = Math.min(...['system-ui', 'Georgia'].map((f) => stack.indexOf(f)).filter((i) => i >= 0))
      expect(stack.indexOf('Noto Sans Telugu')).toBeGreaterThan(0)
      expect(stack.indexOf('Noto Sans Telugu')).toBeLessThan(generic)
    }
  })

  it('V-5: the font package is pinned exactly and its licence is OFL-1.1 (free)', () => {
    const pkg = JSON.parse(read('package.json')) as { dependencies: Record<string, string> }
    expect(pkg.dependencies['@fontsource-variable/noto-sans-telugu']).toMatch(/^\d+\.\d+\.\d+$/)
    const font = JSON.parse(read('node_modules/@fontsource-variable/noto-sans-telugu/package.json')) as {
      license: string
    }
    expect(font.license).toBe('OFL-1.1')
  })
})
