// @vitest-environment node
// FND-004 AC-1 (matches the prototype): every utility class written in the components must
// exist in the token-only Tailwind theme. A class Tailwind does not know (e.g. `h-16` after the
// spacing reset) silently produces no CSS, so the component would not look like the prototype.
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { compile } from '@tailwindcss/node'
import { describe, expect, it } from 'vitest'

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const UI = path.join(WEB, 'src', 'ui')
const UTILITY = /^!?[a-z0-9:/[\]().\-_%]+$/

// Static parts of string and template literals that look like class lists.
function classLists(source: string): string[] {
  const out: string[] = []
  for (const m of source.matchAll(/'([^'\n]*)'|"([^"\n]*)"|`([^`]*)`/g)) {
    // Only one of the three groups matched; the others are undefined at runtime.
    const text = (m.slice(1).find((g: string | undefined) => g !== undefined) ?? '').replace(
      /\$\{[^}]*\}/g,
      ' ',
    )
    const tokens = text.split(/\s+/).filter(Boolean)
    if (tokens.length >= 2 && tokens.every((t) => UTILITY.test(t)) && tokens.some((t) => t.includes('-')))
      out.push(...tokens)
  }
  return out
}

describe('component classes', () => {
  it('AC-1: every utility class used by the UI kit generates CSS from the token theme', async () => {
    const dir = path.join(WEB, 'src', 'styles')
    const tw = await compile(readFileSync(path.join(dir, 'index.css'), 'utf8'), {
      base: dir,
      onDependency: () => undefined,
    })
    const files = readdirSync(UI).filter((f) => f.endsWith('.tsx') && !f.endsWith('.test.tsx'))
    const used = [...new Set(files.flatMap((f) => classLists(readFileSync(path.join(UI, f), 'utf8'))))]
    expect(used.length).toBeGreaterThan(40)
    // Tailwind writes the class as a selector with every special character backslash-escaped.
    const empty = used.filter((c) => !tw.build([c]).includes('.' + c.replace(/([^a-zA-Z0-9_-])/g, '\\$1')))
    expect(empty).toEqual([])
  })
})
