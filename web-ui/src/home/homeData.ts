// CX-001: the home page's data, without the Firebase SDK. settings/parlour is public (ACC-006), so one plain
// Firestore REST read is enough — phones on 4G don't download Firebase just to see the home page (AC-1).
import type { Block } from '../booking/blocks'
import { readSettings } from '../booking/readSettings'
import { parlourDate } from '../booking/slots'
import { whatsappNumber } from '../booking/whatsapp'
import { firebaseSettings } from '../firebase/config'
import type { HomeStore, ParlourHome } from './homeStore'
import { offersQuery, type Offer } from './offers'

type RestValue = Record<string, unknown>

/** A Firestore REST value (`{ stringValue: 'x' }`, `{ mapValue: { fields } }`, …) as a plain value. */
function plain(v: unknown): unknown {
  if (!v || typeof v !== 'object') return null
  const r = v as RestValue
  if ('stringValue' in r) return r.stringValue
  if ('integerValue' in r) return Number(r.integerValue)
  if ('doubleValue' in r) return Number(r.doubleValue)
  if ('booleanValue' in r) return r.booleanValue
  if ('mapValue' in r) return fromRest(((r.mapValue as RestValue | null)?.fields ?? {}) as RestValue)
  if ('arrayValue' in r) {
    const values = (r.arrayValue as RestValue | null)?.values
    return Array.isArray(values) ? values.map(plain) : []
  }
  return null
}

/** A REST document's `fields` as plain values. */
export function fromRest(fields: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, plain(v)]))
}

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '')

/** settings/parlour as the home page shows it; broken hours or breaks fall back as on the booking screens. */
export function readHome(fields: Record<string, unknown>): ParlourHome {
  const { hours, breaks } = readSettings((f) => fields[f])
  return {
    name: text(fields.name),
    tagline: text(fields.tagline),
    area: text(fields.area),
    phone: text(fields.whatsapp),
    hours,
    breaks,
    blocks: [],
    offers: [],
  }
}

/**
 * The number as wa.me and tel: want it: digits with the country code, +91 added to a number saved the Indian way
 * (NTF-007's `whatsappNumber`), so "90000 00000" never dials +90. Null when no usable number is set.
 */
export function telHref(phone: string): string | null {
  const n = whatsappNumber(phone)
  return n ? `tel:+${n}` : null
}

export function whatsappHref(phone: string): string | null {
  const n = whatsappNumber(phone)
  return n ? `https://wa.me/${n}` : null
}

/** Google Maps search for the parlour (C-049); shared with the Worker's reminders (NTF-005). */
export { mapsHref } from '../shared/maps'

/** A blocks/{id} document from the REST list (SET-008 shape); anything unreadable becomes an empty string. */
function readBlock(doc: { name?: unknown; fields?: Record<string, unknown> }): Block {
  const f = fromRest(doc.fields ?? {})
  const opt = (v: unknown) => (typeof v === 'string' ? v : null)
  return {
    id: typeof doc.name === 'string' ? (doc.name.split('/').pop() ?? '') : '',
    from: text(f.from),
    to: text(f.to),
    start: opt(f.start),
    end: opt(f.end),
    reason: text(f.reason),
  }
}

/** An offers/{id} document from the REST list (CX-004); one without a title or a valid end is skipped. */
function readOffer(doc: { name?: unknown; fields?: Record<string, unknown> }): Offer[] {
  const f = doc.fields ?? {}
  const title = text(plain(f.title))
  const end = (f.endsAt as { timestampValue?: unknown } | undefined)?.timestampValue
  const endsAt = typeof end === 'string' ? new Date(end) : null
  const id = typeof doc.name === 'string' ? (doc.name.split('/').pop() ?? '') : ''
  return title && endsAt && !Number.isNaN(endsAt.getTime()) ? [{ id, title, endsAt }] : []
}

/** The documents of a REST :runQuery answer (rows without one, like a bare readTime, are skipped). */
async function queryRows<T>(
  read: Promise<Response>,
  row: (doc: { name?: unknown; fields?: Record<string, unknown> }) => T[],
): Promise<T[] | null> {
  // Any failure (no answer, an error status, or a body that drops mid-way) gives null: only this part is hidden.
  return read
    .then(async (r) => {
      if (!r.ok) return null
      const rows = (await r.json()) as { document?: { name?: unknown; fields?: Record<string, unknown> } }[]
      return Array.isArray(rows) ? rows.flatMap((x) => (x.document ? row(x.document) : [])) : null
    })
    .catch(() => null)
}

/**
 * Reads index.html started while the app downloaded (AC-1): settings/parlour, today's blocks query and (CX-004)
 * the offers still to come. `offers` is optional: a page cached before CX-004 starts only the first two.
 */
export interface EarlyRead {
  settings: Promise<Response>
  blocks: Promise<Response>
  offers?: Promise<Response>
}

/**
 * The blocks that end today or later (CX-003): past blocks are never deleted, so listing them all would cost one
 * Firestore read each on every home visit. index.html sends the same query (keep the two in step).
 */
export function blocksQuery(today: string) {
  return {
    structuredQuery: {
      from: [{ collectionId: 'blocks' }],
      where: {
        fieldFilter: {
          field: { fieldPath: 'to' },
          op: 'GREATER_THAN_OR_EQUAL',
          value: { stringValue: today },
        },
      },
    },
  }
}

/**
 * Reads `${base}/settings/parlour` and the blocks still to come (CX-003). A missing settings document means "not set
 * up yet" (null); a failed settings read rejects. A failed blocks read only leaves `blocks` null, so the details
 * still show and just the open-now badge is hidden. `early` hands over reads already started (index.html, AC-1);
 * they are used once, later loads (Try again) fetch afresh. `today` is the parlour's date.
 */
export function restHomeStore(
  base: string,
  apiKey: string,
  get: typeof fetch = fetch,
  early?: () => EarlyRead | undefined,
  today: () => string = () => parlourDate(new Date()),
  now: () => Date = () => new Date(),
): HomeStore {
  let first = early
  const key = encodeURIComponent(apiKey)
  return {
    async load() {
      const started = first?.()
      first = undefined
      const query = (body: object) =>
        get(`${base}:runQuery?key=${key}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        })
      const blocksRead = queryRows(started?.blocks ?? query(blocksQuery(today())), (d) => [readBlock(d)])
      const offersRead = queryRows(started?.offers ?? query(offersQuery(now().toISOString())), readOffer)
      const [res, blocks, offers] = await Promise.all([
        started?.settings ?? get(`${base}/settings/parlour?key=${key}`),
        blocksRead,
        offersRead,
      ])
      if (res.status === 404) return null
      if (!res.ok) throw new Error(`settings/parlour: HTTP ${String(res.status)}`)
      const body = (await res.json()) as { fields?: Record<string, unknown> }
      return { ...readHome(fromRest(body.fields ?? {})), blocks, offers }
    },
  }
}

/** An early read is only used this long after the page loaded; one left over from an earlier visit is stale. */
const EARLY_READ_MS = 10_000

/**
 * The reads index.html started for the home page (production only), if any — taken at most once, and only while
 * the page is fresh (`msSinceLoad` = `performance.now()`), so a visit to home minutes later reads afresh.
 */
export function takeEarlyRead(msSinceLoad = performance.now()): EarlyRead | undefined {
  const w = window as { parlourHome?: EarlyRead }
  const p = w.parlourHome
  delete w.parlourHome
  return msSinceLoad <= EARLY_READ_MS ? p : undefined
}

/** The app's store: the emulator in development (C-009), Firestore's REST endpoint otherwise. */
export function defaultHomeStore(): HomeStore {
  const s = firebaseSettings(import.meta.env)
  // `import.meta.env.DEV` is false in production builds, so the emulator address is removed (FND-006 AC-2).
  const host =
    import.meta.env.DEV && s.emulators ? 'http://127.0.0.1:8080' : 'https://firestore.googleapis.com'
  return restHomeStore(
    `${host}/v1/projects/${s.options.projectId}/databases/(default)/documents`,
    s.options.apiKey,
    fetch,
    () => takeEarlyRead(),
  )
}
