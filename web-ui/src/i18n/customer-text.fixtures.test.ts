// LNG-002 V-1: the hard-coded text scanner (src/test/hardcodedText.ts) on small snippets: every hole a reviewer
// found is caught, and keys, class names, paths and other code strings are not. Also englishLeft (src/test/telugu.tsx).
import { describe, expect, it } from 'vitest'
import { hardcodedText } from '../test/hardcodedText'
import { englishLeft } from '../test/telugu'

const caught = (code: string, file = 'x.tsx') =>
  hardcodedText(code, file).map((hit) => hit.replace(/^\d+: /, ''))

describe('LNG-002 V-1: the scanner catches hard-coded text', () => {
  it.each([
    ['V-1: a quoted JSX child', `const A = () => <p>{'Booked'}</p>`, 'Booked'],
    ['V-1: a double-quoted JSX child', `const A = () => <p>{"Your bookings"}</p>`, 'Your bookings'],
    [
      'V-1: a template with words in an attribute',
      'const A = () => <a aria-label={`Open ${x}`} />',
      'Open {}',
    ],
    ['V-1: a ternary of strings', `const A = () => <p>{ok ? 'Booked' : 'Declined'}</p>`, 'Declined'],
    ['V-1: a short ternary word', `const A = () => <p>{ok ? 'Yes' : 'No'}</p>`, 'No'],
    ['V-1: text after an expression', `const A = () => <p>{count} selected</p>`, 'selected'],
    ['V-1: lower-case JSX text', `const A = () => <p>or sign in</p>`, 'or sign in'],
    ['V-1: bracket-led JSX text', `const A = () => <p>(optional)</p>`, '(optional)'],
    ['V-1: a short word as JSX text', `const A = () => <button>OK</button>`, 'OK'],
    ['V-1: the text= prop', `const A = () => <EmptyState text="Nothing yet" />`, 'Nothing yet'],
    ['V-1: aria-valuetext', `const A = () => <div aria-valuetext="half" />`, 'half'],
    ['V-1: aria-description', `const A = () => <div aria-description="Opens a menu" />`, 'Opens a menu'],
    ['V-1: a short aria-label', `const A = () => <button aria-label="No" />`, 'No'],
    ['V-1: a braced attribute literal', `const A = () => <img alt={'Hair'} />`, 'Hair'],
    ['V-1: a fallback with ??', `const A = () => <p>{name ?? 'A customer'}</p>`, 'A customer'],
    ['V-1: a placeholder', `const A = () => <input placeholder="Your name" />`, 'Your name'],
  ])('%s', (_, code, text) => {
    expect(caught(code)).toContain(text)
  })

  it.each([
    [
      'V-1: a capitalised word in a .ts helper',
      `export const label = (s) => (s ? 'Booked' : 'Declined')`,
      'Booked',
    ],
    ['V-1: two words in a .ts helper', `export const none = 'no slots left'`, 'no slots left'],
    [
      'V-1: a sentence in a .ts helper',
      `errors.title = 'Enter what the offer is.'`,
      'Enter what the offer is.',
    ],
    ['V-1: a label property in a .ts helper', `export const chip = { label: 'busy' }`, 'busy'],
    [
      'V-1: a template sentence in a .ts helper',
      'const s = `Includes ${n} services`',
      'Includes {} services',
    ],
  ])('%s', (_, code, text) => {
    expect(caught(code, 'x.ts')).toContain(text)
  })
})

describe('LNG-002 V-1: the scanner ignores code strings', () => {
  it.each([
    ['V-1: message keys', `const A = () => <p aria-label={t('home.bookNow')}>{t('menu.title', { n })}</p>`],
    ['V-1: key-shaped values anywhere', `const k = 'status.title.requested'`],
    [
      'V-1: Tailwind classes',
      'const A = () => <p className={`flex items-center gap-2 ${on ? "text-ink" : ""}`} />',
    ],
    [
      'V-1: a class list in a variable',
      `const CARD = 'flex flex-col gap-2 rounded-card border border-line p-4'`,
    ],
    [
      'V-1: route paths and URLs',
      `const A = () => <Link to="/book/slots" href="https://maps.google.com/?q=x" />`,
    ],
    [
      'V-1: ids, roles, types and test ids',
      `const A = () => <input id="phone" role="status" type="tel" data-testid="Big Box" />`,
    ],
    ['V-1: single identifiers', `const lang = 'en'; const s = 'requested'; if (e.key === 'Escape') go()`],
    ['V-1: imports', `import { x } from './Some Page'; const m = import('../Owner Area')`],
    ['V-1: comments', `// Shows the Booked chip\nconst A = () => <p>{/* Booked */}{t('a.b')}</p>`],
    [
      'V-1: logs and thrown errors',
      `console.warn('Could not load'); log('Push failed'); throw new Error('Bad slot')`,
    ],
    ['V-1: DOM selectors and CSS values', `el.querySelectorAll('li button'); const w = 'calc(100% - 2rem)'`],
    [
      'V-1: literal types and case labels',
      `type S = 'Booked' | 'Declined'; switch (s) { case 'Booked': break }`,
    ],
    ['V-1: a rel attribute', `const A = () => <a rel="noopener noreferrer" target="_blank" />`],
    ['V-1: PascalCase identifiers', `const name = 'NotFound'; const e = 'FirebaseError'`],
    ['V-1: symbols with no letters', `const A = () => <p>{a} · {b} – ₹</p>`],
  ])('%s', (_, code) => {
    expect(caught(code)).toEqual([])
  })
})

describe('LNG-002 V-1: englishLeft finds English left on a rendered screen', () => {
  const left = (html: string, allowed: string[] = []) => {
    const root = document.createElement('div')
    root.innerHTML = html
    return englishLeft(root, allowed)
  }

  it('V-1: checks aria-valuetext, aria-description and button values', () => {
    expect(left('<div aria-valuetext="half"></div>')).toEqual(['aria-valuetext: half'])
    expect(left('<div aria-description="Opens"></div>')).toEqual(['aria-description: Opens'])
    expect(left('<input type="submit" value="Send">')).toEqual(['value: Send'])
    expect(left('<button value="Go">పంపు</button>')).toEqual(['value: Go'])
  })

  it('V-1: flags 2-letter words, and keeps brands, AM/PM and English', () => {
    expect(left('<p>సరే OK</p>')).toEqual(['text: సరే OK'])
    expect(left('<p>4:00 PMకి iPhoneలో WhatsApp English</p>')).toEqual([])
  })

  it('V-1: owner-typed text is removed only as a whole occurrence, never inside an app word', () => {
    expect(left('<p>Hair · ₹500</p>', ['Hair'])).toEqual([])
    expect(left('<p>Haircut</p>', ['Hair'])).toEqual(['text: Haircut'])
    expect(left('<p>Booked</p>', ['Book'])).toEqual(['text: Booked'])
  })
})
