// @vitest-environment node
// FND-004 V-1: the `min-h-tap` / `min-w-tap` utilities the components use really resolve to the
// --tap token, and that token is at least 44 px (WCAG 2.5.5 target size; we use 48).
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { compile } from '@tailwindcss/node'
import { describe, expect, it } from 'vitest'

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

describe('touch target size', () => {
  it('V-1: min-h-tap and min-w-tap compile to the --tap token, which is at least 44px', async () => {
    const dir = path.join(WEB, 'src', 'styles')
    const tw = await compile(readFileSync(path.join(dir, 'index.css'), 'utf8'), {
      base: dir,
      onDependency: () => undefined,
    })
    const css = tw.build(['min-h-tap', 'min-w-tap'])
    expect(css).toMatch(/\.min-h-tap\s*{\s*min-height:\s*var\(--tap\)/)
    expect(css).toMatch(/\.min-w-tap\s*{\s*min-width:\s*var\(--tap\)/)
    const tap = /--tap:\s*(\d+)px/.exec(readFileSync(path.join(dir, 'tokens.css'), 'utf8'))
    expect(Number(tap?.[1])).toBeGreaterThanOrEqual(44)
  })
})
