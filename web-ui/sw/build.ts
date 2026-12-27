// CX-013: turns sw/sw.js into the deployed /sw.js. Every built file goes into PRECACHE, and VERSION is a hash of
// that list, so each deploy has a new worker (browsers re-install it) and a new cache (the old one is deleted).
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Plugin } from 'vite'

/** The worker's source with the built files ("/assets/…") written in. Pure, for tests. */
export function serviceWorkerSource(template: string, files: readonly string[]): string {
  const list = [...files].sort()
  const version = createHash('sha256').update(list.join('\n')).digest('hex').slice(0, 12)
  return template.replace("'__VERSION__'", `'${version}'`).replace("'__PRECACHE__'", JSON.stringify(list))
}

/** Vite plugin (build only): emits /sw.js listing every file of this build. */
export function serviceWorkerPlugin(): Plugin {
  const template = path.join(path.dirname(fileURLToPath(import.meta.url)), 'sw.js')
  return {
    name: 'parlour-service-worker',
    apply: 'build',
    generateBundle(_options, bundle) {
      const files = Object.keys(bundle)
        .filter((f) => f.startsWith('assets/'))
        .map((f) => `/${f}`)
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: serviceWorkerSource(readFileSync(template, 'utf8'), files),
      })
    },
  }
}
