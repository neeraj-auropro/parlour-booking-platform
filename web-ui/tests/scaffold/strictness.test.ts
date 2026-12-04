// V-1: TypeScript strict mode is on, and `any` is a lint ERROR (severity 2), not a warning.
import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { ESLint } from 'eslint'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'
import { copyWebUi, removeCopy, run, WEB } from './helpers'

function parseConfig(file: string) {
  const read = ts.readConfigFile(file, (p) => ts.sys.readFile(p))
  expect(read.error, file).toBeUndefined()
  return ts.parseJsonConfigFileContent(read.config, ts.sys, path.dirname(file), undefined, file)
}

// The root tsconfig.json, or, when it is a solution file, every project it references.
function projectConfigs(): string[] {
  const root = path.join(WEB, 'tsconfig.json')
  const refs = parseConfig(root).projectReferences ?? []
  return refs.length
    ? refs.map((r) => (r.path.endsWith('.json') ? r.path : path.join(r.path, 'tsconfig.json')))
    : [root]
}

describe('strictness', () => {
  it('V-1: TypeScript strict is on and any is a lint error, not a warning', async () => {
    const configs = projectConfigs()
    expect(configs.length).toBeGreaterThan(0)
    for (const file of configs) {
      const parsed = parseConfig(file)
      expect(parsed.errors, file).toEqual([])
      expect(parsed.options.strict, file).toBe(true)
    }

    const dir = copyWebUi()
    try {
      writeFileSync(path.join(dir, 'src', 'probe.ts'), 'export const x: any = 1\n')
      const results = await new ESLint({ cwd: dir }).lintFiles(['src/probe.ts'])
      expect(results).toHaveLength(1)
      const anyRule = results[0].messages.filter((m) => m.ruleId === '@typescript-eslint/no-explicit-any')
      expect(anyRule).toHaveLength(1)
      expect(anyRule[0].severity).toBe(2)
    } finally {
      removeCopy(dir)
    }
  })

  // Review of PR #67 (S-2): app code runs in the browser, so Node-only globals must not type-check there.
  it('V-1: browser code in src/ cannot use Node-only globals such as process', () => {
    const dir = copyWebUi()
    try {
      writeFileSync(path.join(dir, 'src', 'uses-process.ts'), 'export const mode = process.env.NODE_ENV\n')
      const r = run('npx', ['--no-install', 'tsc', '-b', '--noEmit'], dir)
      expect(r.code, r.out).not.toBe(0)
      expect(r.out).toContain('uses-process.ts(1,')
      expect(r.out).toMatch(/Cannot find name 'process'/)
    } finally {
      removeCopy(dir)
    }
  })
})
