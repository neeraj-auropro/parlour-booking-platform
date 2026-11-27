// V-3: the reference-style fe- tasks and the pre-commit hooks really run against the scaffold
// (not "skipping") and pass, and Prettier picks up the committed web-ui/.prettierrc.json.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import prettier from 'prettier'
import { describe, expect, it } from 'vitest'
import { ROOT, run, WEB } from './helpers'

describe('reference tooling', () => {
  it('V-3: fe- tasks and pre-commit hooks pass against the scaffold, Prettier uses the committed config', async () => {
    for (const task of ['fe-lint', 'fe-format-check', 'fe-typecheck', 'fe-test']) {
      const r = run('python', ['tools/run.py', task], ROOT)
      expect(r.code, `${task}\n${r.out}`).toBe(0)
      expect(r.out, task).not.toContain('skipping')
    }

    for (const stage of ['pre-commit', 'pre-push']) {
      const r = run('python', ['-m', 'pre_commit', 'run', '--all-files', '--hook-stage', stage], ROOT)
      expect(r.code, `${stage}\n${r.out}`).toBe(0)
    }

    const committed: unknown = JSON.parse(readFileSync(path.join(WEB, '.prettierrc.json'), 'utf8'))
    const resolved = await prettier.resolveConfig(path.join(WEB, 'src', 'App.tsx'))
    expect(resolved).toEqual(committed)
  })
})
