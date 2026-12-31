// LNG-002 V-1: no user-visible English typed into a customer screen's or helper's source; it lives in the message
// files. Screens are also rendered in Telugu and checked for English left over (englishLeft in src/test/telugu.tsx).
// The matcher (src/test/hardcodedText.ts) is proven on small snippets in customer-text.fixtures.test.ts.
import { describe, expect, it } from 'vitest'
import { hardcodedText } from '../test/hardcodedText'

/** Every source file under src, as text (Vite's import.meta.glob: no Node types needed). */
const GLOB = import.meta.glob<string>(['../**/*.ts', '../**/*.tsx', '!../**/*.test.*', '!../**/*.d.ts'], {
  query: '?raw',
  import: 'default',
  eager: true,
})
/** By path under src (Vite names this folder's own files `./x`, the rest `../folder/x`). */
const SOURCES: Record<string, string> = Object.fromEntries(
  Object.entries(GLOB).map(([path, code]) => [
    path.startsWith('./') ? `i18n/${path.slice(2)}` : path.slice(3),
    code,
  ]),
)
/** Folders with customer screens and the helpers that build their text. */
const CUSTOMER = [
  'app',
  'account',
  'i18n',
  'booking',
  'gallery',
  'home',
  'install',
  'notifications',
  'push',
  'ui',
]
/** Files with no customer text, or whose text belongs to another story (LNG-003 owner, LNG-004 messages). */
const SKIP = new Set([
  'app/Placeholder.tsx', // owner pages only (LNG-003)
  'app/routes.tsx', // its only text is the owner route's loading label (LNG-003)
  'booking/whatsapp.ts', // WhatsApp pre-filled texts (LNG-004)
  'booking/calendar.ts', // calendar file texts (LNG-004)
  'notifications/notices.ts', // bell and push titles (LNG-004)
  'notifications/ownerMessage.ts', // the owner's WhatsApp messages (LNG-004)
  'i18n/format.ts', // the English formatter: its day and month names are the English language's own output
  'i18n/catalogue.ts', // looks up keys; holds no text
])
/** The message files themselves: the one place text belongs. */
const isMessageFile = (name: string) => name.startsWith('i18n/messages/')
const each = (texts: string[], why: string) => Object.fromEntries(texts.map((text) => [text, why]))
const OWNER_DATES =
  'owner-only: describeBlock and shortDate (owner blocks list, LNG-003; calendar file LNG-004)'
/** Hits that are not customer text, by file and exact text, each with its reason. Keep this list short. */
const ALLOWED: Record<string, Record<string, string>> = {
  'booking/blocks.ts': {
    ...each(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], OWNER_DATES),
    ...each(
      ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
      OWNER_DATES,
    ),
    ...each(['whole day', 'whole days'], OWNER_DATES),
  },
  'booking/slots.ts': each(
    ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
    'DAYS names are read only by owner screens (hours, LNG-003); customer screens use DAYS keys with the formatter',
  ),
  'booking/packages.ts': {
    ...each(
      [
        'a removed service',
        'Hidden from customers: includes {}, which {} not on the menu.',
        'Hidden from customers: a package needs at least 2 services.',
      ],
      'owner-only: why a package is hidden, shown on the owner packages screen (LNG-003)',
    ),
    "Hidden from customers: the price is no longer below the services' full":
      'owner-only, as above (LNG-003)',
  },
  'home/offers.ts': each(
    [
      'Enter what the offer is.',
      'Keep it to 60 characters or fewer.',
      'Choose the last day of the offer.',
      'The last day must be today or later.',
      'Choose a last day within a year.',
    ],
    'owner-only: checkOffer validates the owner offers form (LNG-003)',
  ),
  'notifications/NotificationsList.tsx': {
    'New requests, cancellations and changes will show here.':
      "owner-only: the owner bell's empty text (LNG-003)",
  },
  'booking/BookingStatus.tsx': {
    'the parlour': 'fallback name inside the calendar file, whose words stay English until LNG-004',
  },
  'booking/reviewStore.ts': {
    'This visit already has a review':
      'an Error message, never shown: LeaveReview catches AlreadyReviewed by type',
  },
  'notifications/pushClient.ts': { 'Bearer {}': 'an HTTP Authorization header, never shown' },
  'i18n/languages.ts': { English: 'the language picker names each language in its own script, on purpose' },
  'home/HomePage.tsx': {
    Parlour:
      'C-008 placeholder parlour name before the owner sets hers; a name, shown as typed in every language',
  },
}

describe('LNG-002 V-1: customer screens have no hard-coded text', () => {
  const all = Object.keys(SOURCES).filter(
    (name) => CUSTOMER.includes(name.split('/')[0]) && !SKIP.has(name) && !isMessageFile(name),
  )

  it('V-1: the scan covers the customer screens and their helpers', () => {
    expect(all.filter((n) => n.endsWith('.tsx')).length).toBeGreaterThan(35)
    expect(all.filter((n) => n.endsWith('.ts')).length).toBeGreaterThan(40)
  })

  for (const name of all)
    it(`V-1: ${name} has no English text or accessible name outside the message files`, () => {
      const allowed = ALLOWED[name] ?? {}
      const found = hardcodedText(SOURCES[name], name).filter(
        (hit) => !(hit.replace(/^\d+: /, '') in allowed),
      )
      expect(found, name).toEqual([])
    })

  it('V-1: every allowlist entry still matches a hit (no stale exceptions)', () => {
    for (const [name, texts] of Object.entries(ALLOWED)) {
      const hits = hardcodedText(SOURCES[name] ?? '', name).map((hit) => hit.replace(/^\d+: /, ''))
      for (const text of Object.keys(texts)) expect(hits, `${name}: ${text}`).toContain(text)
    }
  })
})
