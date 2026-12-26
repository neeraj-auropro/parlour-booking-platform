// CX-001: the home page's data, without the Firebase SDK. settings/parlour is public (ACC-006), so one plain
// Firestore REST read is enough — phones on 4G don't download Firebase just to see the home page (AC-1).
import type { Block } from '../booking/blocks'
import { readSettings } from '../booking/readSettings'
import { firebaseSettings } from '../firebase/config'
import type { HomeStore, ParlourHome } from './homeStore'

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
  }
}

/** The number's digits with its country code, or null if it can't be a phone number. */
function digits(phone: string): string | null {
  const d = phone.replace(/\D/g, '')
  return d.length >= 10 && d.length <= 15 ? d : null
}

export function telHref(phone: string): string | null {
  const d = digits(phone)
  return d ? `tel:+${d}` : null
}

export function whatsappHref(phone: string): string | null {
  const d = digits(phone)
  return d ? `https://wa.me/${d}` : null
}

/** Google Maps search for the parlour (no coordinates are stored; C-049). */
export function mapsHref(name: string, area: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${name}, ${area}`)}`
}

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

/** Reads index.html started while the app downloaded (AC-1): settings/parlour and the blocks list. */
export interface EarlyRead {
  settings: Promise<Response>
  blocks: Promise<Response>
}

/**
 * Reads `${base}/settings/parlour` and the public `blocks` list (CX-003). A missing settings document means "not
 * set up yet" (null); anything else not OK rejects. `early` hands over reads already started (index.html, AC-1);
 * they are used once, later loads (Try again) fetch afresh.
 */
export function restHomeStore(
  base: string,
  apiKey: string,
  get: typeof fetch = fetch,
  early?: () => EarlyRead | undefined,
): HomeStore {
  let first = early
  const key = encodeURIComponent(apiKey)
  return {
    async load() {
      const started = first?.()
      first = undefined
      const [res, blocksRes] = await Promise.all([
        started?.settings ?? get(`${base}/settings/parlour?key=${key}`),
        started?.blocks ?? get(`${base}/blocks?key=${key}&pageSize=300`),
      ])
      if (res.status === 404) return null
      if (!res.ok) throw new Error(`settings/parlour: HTTP ${String(res.status)}`)
      if (!blocksRes.ok) throw new Error(`blocks: HTTP ${String(blocksRes.status)}`)
      const body = (await res.json()) as { fields?: Record<string, unknown> }
      const list = (await blocksRes.json()) as {
        documents?: { name?: unknown; fields?: Record<string, unknown> }[]
      }
      return { ...readHome(fromRest(body.fields ?? {})), blocks: (list.documents ?? []).map(readBlock) }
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
