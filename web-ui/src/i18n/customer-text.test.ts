// LNG-002 V-1: no user-visible English typed into a customer screen's source; it lives in the message files.
// Screens are also rendered in Telugu and checked for English left over (englishLeft in src/test/telugu.tsx).
import { describe, expect, it } from 'vitest'

/** Every source file under src, as text (Vite's import.meta.glob: no Node types needed). */
const SOURCES = import.meta.glob<string>(['../**/*.ts', '../**/*.tsx', '!../**/*.test.*', '!../**/*.d.ts'], {
  query: '?raw',
  import: 'default',
  eager: true,
})
/** Folders with customer screens and the helpers that build their text. */
const CUSTOMER = ['app', 'account', 'booking', 'gallery', 'home', 'install', 'notifications', 'push', 'ui']
/** Files with no customer text, or whose text belongs to another story (LNG-003 owner, LNG-004 messages). */
const SKIP = new Set([
  'app/Placeholder.tsx', // owner pages only (LNG-003)
  'app/routes.tsx', // its only text is the owner route's loading label (LNG-003)
  'booking/whatsapp.ts', // WhatsApp pre-filled texts (LNG-004)
  'booking/calendar.ts', // calendar file texts (LNG-004)
  'notifications/notices.ts', // bell and push titles (LNG-004)
  'notifications/ownerMessage.ts', // the owner's WhatsApp messages (LNG-004)
])

/** Drops comments, so a doc comment's English is not mistaken for screen text. */
const noComments = (code: string) =>
  code
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:'"`])\/\/.*$/gm, '$1')
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')

const PATTERNS: [string, RegExp][] = [
  // <p>Some words</p>, or JSX text on its own line between tags (not `=> Promise<…>` in a type)
  ['JSX text', /(?<![=-])>\s*([A-Z][a-z]+[^<>{}\n]*[a-z][^<>{}\n]*)\s*(<|\n)/g],
  // aria-label="Close", placeholder="…", title="…", alt="…", and the UI kit's label/message/why props
  [
    'attribute',
    /\b(aria-label|placeholder|title|alt|label|message|why|hint|description|error)=["']([^"']*[A-Za-z]{3,}[^"']*)["']/g,
  ],
]

describe('LNG-002 V-1: customer screens have no hard-coded text', () => {
  const all = Object.keys(SOURCES)
    .map((path) => path.slice(3))
    .filter((name) => CUSTOMER.includes(name.split('/')[0]) && !SKIP.has(name))

  it('V-1: the scan covers the customer screens', () => {
    expect(all.length).toBeGreaterThan(40)
  })

  for (const name of all) {
    if (!name.endsWith('.tsx')) continue
    it(`V-1: ${name} has no English text or accessible name outside the message files`, () => {
      const code = noComments(SOURCES[`../${name}`])
      const found: string[] = []
      for (const [kind, re] of PATTERNS)
        for (const m of code.matchAll(re)) {
          const text = (m[2] && kind === 'attribute' ? m[2] : m[1]).trim()
          // class names and code-looking values are not text
          if (kind === 'attribute' && /^[a-z-]+(\s[a-z-:/[\]0-9.]+)*$/.test(text)) continue
          found.push(`${kind}: ${text.slice(0, 60)}`)
        }
      expect(found, name).toEqual([])
    })
  }
})
