// Small helpers for the scaffold tests: run a real command and capture everything it prints,
// and make a throwaway copy of web-ui/ to break on purpose.
import { spawnSync } from 'node:child_process'
import { cpSync, mkdtempSync, rmSync, symlinkSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
export const ROOT = path.resolve(WEB, '..')

export interface RunResult {
  code: number
  out: string
}

// npm and npx are .cmd files on Windows, which Node only starts through a shell; there the
// command goes as one string (Node deprecates args + shell, DEP0190). Arguments passed here are
// fixed in the tests and never contain spaces, so shell quoting is not a concern.
export function run(cmd: string, args: string[], cwd: string): RunResult {
  const options = {
    cwd,
    encoding: 'utf8' as const,
    env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' },
  }
  const r =
    process.platform === 'win32'
      ? spawnSync([cmd, ...args].join(' '), { ...options, shell: true })
      : spawnSync(cmd, args, options)
  return { code: r.status ?? -1, out: `${r.stdout}\n${r.stderr}` }
}

export function tempDir(prefix: string): string {
  return mkdtempSync(path.join(tmpdir(), `fnd001-${prefix}-`))
}

export function removeDir(dir: string): void {
  rmSync(dir, { recursive: true, force: true, maxRetries: 5 })
}

const SKIP = new Set(['node_modules', 'dist', 'coverage', '.vite'])

// Copy web-ui/ (without installed or built folders) and link the installed node_modules,
// so a broken file can be checked without touching the real working tree or reinstalling.
export function copyWebUi(): string {
  const dir = path.join(tempDir('copy'), 'web-ui')
  cpSync(WEB, dir, {
    recursive: true,
    filter: (src) => !SKIP.has(path.basename(src)) || path.dirname(src) !== WEB,
  })
  symlinkSync(path.join(WEB, 'node_modules'), path.join(dir, 'node_modules'), 'junction')
  return dir
}

// Unlink the node_modules junction first so deleting the copy can never reach the real one.
export function removeCopy(dir: string): void {
  unlinkSync(path.join(dir, 'node_modules'))
  removeDir(path.dirname(dir))
}
