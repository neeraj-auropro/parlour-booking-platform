// AC-2: one deliberately broken file makes `npm run check` fail and point at it.
// Each case runs in a throwaway copy of web-ui/, so the real working tree is never touched.
import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { copyWebUi, removeCopy, run } from './helpers'

// `file` is relative to web-ui/; a bare name goes in src/.
function checkWith(file: string, source: string) {
  const dir = copyWebUi()
  try {
    writeFileSync(path.join(dir, file.includes('/') ? file : path.join('src', file)), source)
    return run('npm', ['run', 'check'], dir)
  } finally {
    removeCopy(dir)
  }
}

describe('npm run check on broken files', () => {
  it('AC-2: npm run check fails and names the file and line for a type error', () => {
    const r = checkWith('broken-type.ts', "export const n: number = 'x'\n")
    expect(r.code, r.out).not.toBe(0)
    expect(r.out).toContain('broken-type.ts(1,')
    expect(r.out).toContain('TS2322')
  })

  it('AC-2: npm run check fails and names the file and line for a lint error', () => {
    const r = checkWith('broken-lint.ts', 'const unused = 1\nexport {}\n')
    expect(r.code, r.out).not.toBe(0)
    expect(r.out).toContain('broken-lint.ts')
    expect(r.out).toMatch(/\s1:7\s+error/)
    expect(r.out).toContain('no-unused-vars')
  })

  it('AC-2: npm run check fails and names the file for unformatted code', () => {
    const r = checkWith('broken-format.ts', 'export const   x =  {a:1};\n')
    expect(r.code, r.out).not.toBe(0)
    expect(r.out).toContain('broken-format.ts')
    expect(r.out).toContain('Code style issues')
  })

  // Review of PR #67 (S-1): formatting must cover every file, not only src/.
  it('AC-2: npm run check fails and names the file for unformatted code outside src/ (tests, JSON)', () => {
    const inTests = checkWith('tests/broken-format.ts', 'export const   x =  {a:1};\n')
    expect(inTests.code, inTests.out).not.toBe(0)
    expect(inTests.out).toContain('broken-format.ts')
    expect(inTests.out).toContain('Code style issues')

    const json = checkWith('tests/broken.json', '{"a":1,\n      "b":   2}\n')
    expect(json.code, json.out).not.toBe(0)
    expect(json.out).toContain('broken.json')
    expect(json.out).toContain('Code style issues')
  })
})
