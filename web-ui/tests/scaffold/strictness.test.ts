// V-1: TypeScript strict mode is on, and `any` is a lint ERROR (severity 2), not a warning.
import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { ESLint } from 'eslint'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'
import { copyWebUi, removeCopy, WEB } from './helpers'

describe('strictness', () => {
  it('V-1: TypeScript strict is on and any is a lint error, not a warning', async () => {
    const file = path.join(WEB, 'tsconfig.json')
    const read = ts.readConfigFile(file, (p) => ts.sys.readFile(p))
    expect(read.error).toBeUndefined()
    const parsed = ts.parseJsonConfigFileContent(read.config, ts.sys, WEB)
    expect(parsed.errors).toEqual([])
    expect(parsed.options.strict).toBe(true)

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
})
