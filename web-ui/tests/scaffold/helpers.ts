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
// Commands run as a developer would run them: without the test runner's own environment
// (Vitest sets NODE_ENV=test, which would make `npm run build` bundle React's development build).
export function cleanEnv(): NodeJS.ProcessEnv {
  const kept = Object.entries(process.env).filter(([key]) => key !== 'NODE_ENV' && !key.startsWith('VITEST'))
  return { ...Object.fromEntries(kept), FORCE_COLOR: '0', NO_COLOR: '1' }
}

export function run(cmd: string, args: string[], cwd: string): RunResult {
  const options = {
    cwd,
    encoding: 'utf8' as const,
    env: cleanEnv(),
  }
  const r =
    process.platform === 'win32'
      ? spawnSync([cmd, ...args].join(' '), { ...options, shell: true })
      : spawnSync(cmd, args, options)
  if (r.error) return { code: -1, out: `could not run ${cmd}: ${r.error.message}` }
  return { code: r.status ?? -1, out: `${r.stdout}\n${r.stderr}` }
}

export function tempDir(prefix: string): string {
  return mkdtempSync(path.join(tmpdir(), `fnd001-${prefix}-`))
}

export function removeDir(dir: string): void {
  rmSync(dir, { recursive: true, force: true, maxRetries: 5 })
}

const SKIP = new Set(['node_modules', 'dist', 'coverage', '.vite'])

// Top-level installed/built folders and TypeScript build caches are not copied, so each copy
// type-checks from scratch.
function copied(src: string): boolean {
  if (path.dirname(src) !== WEB) return true
  const name = path.basename(src)
  return !SKIP.has(name) && !name.endsWith('.tsbuildinfo')
}

// Copy web-ui/ (without installed or built folders) and link the installed node_modules,
// so a broken file can be checked without touching the real working tree or reinstalling.
export function copyWebUi(): string {
  const parent = tempDir('copy')
  const dir = path.join(parent, 'web-ui')
  try {
    cpSync(WEB, dir, { recursive: true, filter: copied })
    symlinkSync(path.join(WEB, 'node_modules'), path.join(dir, 'node_modules'), 'junction')
  } catch (e) {
    removeDir(parent) // nothing is linked yet if the link failed, so this cannot reach the real one
    throw e
  }
  return dir
}

// Unlink the node_modules junction first so deleting the copy can never reach the real one.
// If the unlink fails, the copy is left in place on purpose and the error names it.
export function removeCopy(dir: string): void {
  const link = path.join(dir, 'node_modules')
  try {
    unlinkSync(link)
  } catch (e) {
    throw new Error(
      `Could not unlink ${link}; left ${path.dirname(dir)} in place. Remove that link with ` +
        `\`cmd /c rmdir "${link}"\` before deleting the folder, or it may delete web-ui/node_modules.`,
      { cause: e },
    )
  }
  removeDir(path.dirname(dir))
}
