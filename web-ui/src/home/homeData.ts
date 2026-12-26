// CX-001: the home page's data, without the Firebase SDK. settings/parlour is public (ACC-006), so one plain
// Firestore REST read is enough — phones on 4G don't download Firebase just to see the home page (AC-1).
import { readSettings } from '../booking/readSettings'
import { whatsappNumber } from '../booking/whatsapp'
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

/** Google Maps search for the parlour (no coordinates are stored; C-049). */
export function mapsHref(name: string, area: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${name}, ${area}`)}`
}

/**
 * Reads `${base}/settings/parlour`. 404 = not set up yet (null); anything else not OK rejects. `early` hands over
 * a read already started (index.html starts one while the app downloads, AC-1); it is used once, later loads
 * (Try again) fetch afresh.
 */
export function restHomeStore(
  base: string,
  apiKey: string,
  get: typeof fetch = fetch,
  early?: () => Promise<Response> | undefined,
): HomeStore {
  let first = early
  return {
    async load() {
      const started = first?.()
      first = undefined
      const res = await (started ?? get(`${base}/settings/parlour?key=${encodeURIComponent(apiKey)}`))
      if (res.status === 404) return null
      if (!res.ok) throw new Error(`settings/parlour: HTTP ${String(res.status)}`)
      const body = (await res.json()) as { fields?: Record<string, unknown> }
      return readHome(fromRest(body.fields ?? {}))
    },
  }
}

/** An early read is only used this long after the page loaded; one left over from an earlier visit is stale. */
const EARLY_READ_MS = 10_000

/**
 * The read index.html started for the home page (production only), if any — taken at most once, and only while
 * the page is fresh (`msSinceLoad` = `performance.now()`), so a visit to home minutes later reads afresh.
 */
export function takeEarlyRead(msSinceLoad = performance.now()): Promise<Response> | undefined {
  const w = window as { parlourHome?: Promise<Response> }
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
