// V-2: Node and every package are pinned, and the pins are committed.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { ROOT, run, WEB } from './helpers'

interface PackageJson {
  engines?: { node?: string }
  dependencies?: Record<string, string>
  devDependencies?: Record<string, string>
}

const EXACT = /^\d+\.\d+\.\d+$/

describe('pinning', () => {
  it('V-2: Node and package versions are pinned', () => {
    const nvmrc = readFileSync(path.join(WEB, '.nvmrc'), 'utf8').trim()
    const pkg = JSON.parse(readFileSync(path.join(WEB, 'package.json'), 'utf8')) as PackageJson

    expect(nvmrc).toMatch(EXACT)
    expect(pkg.engines?.node).toBe(nvmrc)
    expect(process.version).toBe(`v${nvmrc}`)

    const deps = { ...pkg.dependencies, ...pkg.devDependencies }
    expect(Object.keys(deps).length).toBeGreaterThan(0)
    const floating = Object.entries(deps).filter(([, v]) => !EXACT.test(v))
    expect(floating).toEqual([])

    for (const f of ['web-ui/.nvmrc', 'web-ui/package-lock.json']) {
      const tracked = run('git', ['ls-tree', '--name-only', 'HEAD', f], ROOT)
      expect(tracked.out.trim(), `${f} is not committed`).toBe(f)
    }
  })
})
