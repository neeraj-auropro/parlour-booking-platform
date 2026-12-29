// AC-1: a fresh clone installs from the lockfile and passes every check and the build.
// Go-live P3: with no real Firebase project the production build refuses, so the check build is used.
// It clones the current commit, so it proves what is committed, not what is on this disk.
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { removeDir, ROOT, run, tempDir } from './helpers'

const WARNING = /\bwarn(ing)?\b/i

describe('fresh clone', () => {
  const dir = tempDir('clone')
  afterAll(() => {
    removeDir(dir)
  })

  it('AC-1: a fresh clone passes npm ci, npm run check and npm run build:check with zero warnings', () => {
    const sha = run('git', ['rev-parse', 'HEAD'], ROOT).out.trim()
    expect(run('git', ['clone', '--quiet', ROOT, dir], ROOT).code).toBe(0)
    expect(run('git', ['checkout', '--quiet', sha], dir).code).toBe(0)
    const web = path.join(dir, 'web-ui')

    const install = run('npm', ['ci', '--no-fund', '--no-audit'], web)
    expect(install.code, install.out).toBe(0)

    const check = run('npm', ['run', 'check'], web)
    expect(check.code, check.out).toBe(0)
    for (const step of ['lint', 'format:check', 'typecheck', 'test']) {
      expect(check.out, `step "${step}" did not run`).toContain(`> web-ui@0.0.0 ${step}`)
    }
    expect(check.out).not.toMatch(WARNING)

    const build = run('npm', ['run', 'build:check'], web)
    expect(build.code, build.out).toBe(0)
    expect(build.out).not.toMatch(WARNING)

    // No .env.production in a clone: the deployable build stops instead of shipping a demo config.
    const production = run('npm', ['run', 'build'], web)
    expect(production.code).not.toBe(0)
    expect(production.out).toContain('Refusing a production build')
  })
})
