// @vitest-environment node
// LNG-001: what is checked in the files themselves: index.html sets <html lang> before the app loads (V-4),
// signing out keeps the phone's language (V-2), and the prototype shows the picker first (V-7, AI-RULES 8).
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { runInNewContext } from 'node:vm'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { LANG_KEY } from '../../src/i18n/languages'

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const read = (rel: string) => readFileSync(path.join(WEB, rel), 'utf8')

/** Runs index.html's language script with this phone's saved choice and browser languages; returns <html lang>. */
function langAfterScript(
  stored: string | null,
  languages: string[],
  storageThrows = false,
  pathname = '/',
): string {
  const html = read('index.html')
  const script = /<script data-lang>([\s\S]*?)<\/script>/.exec(html)?.[1]
  expect(script, 'index.html has a <script data-lang> block').toBeTruthy()
  const documentElement = { lang: 'en' }
  runInNewContext(script ?? '', {
    document: { documentElement },
    location: { pathname },
    navigator: { languages, language: languages[0] ?? '' },
    localStorage: {
      getItem: (k: string) => {
        if (storageThrows) throw new Error('blocked')
        return k === LANG_KEY ? stored : null
      },
    },
  })
  return documentElement.lang
}

describe('LNG-001 files', () => {
  it('V-4: index.html sets <html lang> from the phone choice, then the browser, then English', () => {
    expect(langAfterScript(null, ['te-IN', 'en'])).toBe('te')
    expect(langAfterScript(null, ['en-IN', 'te'])).toBe('en')
    expect(langAfterScript(null, ['hi-IN'])).toBe('en')
    expect(langAfterScript('te', ['en-IN'])).toBe('te')
    expect(langAfterScript('en', ['te-IN'])).toBe('en')
    expect(langAfterScript('hi', ['te-IN'])).toBe('te')
    expect(langAfterScript(null, ['te-IN'], true)).toBe('te')
    // Q3: the owner area is English until LNG-003, from the first paint of a direct visit
    expect(langAfterScript('te', ['te-IN'], false, '/owner')).toBe('en')
    expect(langAfterScript('te', ['te-IN'], false, '/owner/requests')).toBe('en')
  })

  it('V-2: signing out clears parlour: keys only, so the phone language (parlour-lang) stays', () => {
    const backend = read('src/auth/firebaseBackend.ts')
    expect(backend).toMatch(/startsWith\('parlour:'\)/)
    expect(LANG_KEY.startsWith('parlour:')).toBe(false)
  })

  it('V-7: the prototype has the header language menu and the Language row on Me (profile and sign-in)', () => {
    const proto = readFileSync(path.join(WEB, '..', 'mocks', 'personas-prototype.html'), 'utf8')
    expect(proto).toMatch(/data-lang-button/)
    expect(proto).toMatch(/role="menuitemradio"[^>]*lang="en"[^>]*>English</)
    expect(proto).toMatch(/role="menuitemradio"[^>]*lang="te"[^>]*>తెలుగు</)
    expect(proto).toMatch(/role="radiogroup" aria-label="Language"/)
    // the two Me screens (prototype VIEW functions) each show the Language row
    for (const screen of ['profile() {', '"sign-in"() {']) {
      const start = proto.indexOf(screen)
      const body = proto.slice(start, proto.indexOf('\n  },', start))
      expect(start, screen).toBeGreaterThan(-1)
      expect(body, screen).toContain('${langRow()}')
    }
    // the header button is on customer screens only
    expect(proto).toMatch(/const customer = SCREENS\[current\(\)\]\.p === "customer"/)
  })
})
