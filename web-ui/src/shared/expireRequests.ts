// BKG-011: expire booking requests the owner did not answer in time. Runs on the Worker's cron, writing to
// Firestore through its REST API as a service account (so the security rules don't apply here). Only standard
// fetch is used (no dependencies), so the same code runs in the Workers runtime (worker/src/index.ts imports it from
// here), in the web app's emulator tests and end to end. It lives in web-ui so web-ui stays self-contained (its
// scaffold tests copy only this folder); the app itself never imports it. Sign-in is worker/src/serviceAccount.ts.
import { DEFAULT_RULES } from '../booking/defaults'

/** The two Firestore REST calls the job needs. */
export interface Firestore {
  /** Documents of a structured query (each with name, fields, updateTime). */
  runQuery: (structuredQuery: unknown) => Promise<RestDoc[]>
  /** One atomic commit: true if applied, false if a precondition failed (changed meanwhile, or already exists); throws otherwise. */
  commit: (writes: unknown[]) => Promise<boolean>
  /** "projects/…/databases/(default)/documents": the prefix of every document name. */
  root: string
  /** NTF-004: one document by path ("bookings/b1"), or null if it doesn't exist. */
  get: (path: string) => Promise<RestDoc | null>
}

interface RestValue {
  stringValue?: string
  integerValue?: string
  timestampValue?: string
  mapValue?: { fields?: Record<string, RestValue | undefined> }
}
export interface RestDoc {
  name: string
  updateTime: string
  fields: Record<string, RestValue | undefined>
}

/**
 * Firestore REST client. `base` is ".../v1/projects/<p>/databases/(default)/documents" on Google or the emulator;
 * `token` gives a bearer token (a service-account access token, or "owner" on the emulator).
 */
export function firestoreRest(opts: {
  base: string
  token: () => Promise<string>
  fetch?: typeof fetch
}): Firestore {
  const call = opts.fetch ?? fetch
  const post = async (path: string, body: unknown) =>
    call(`${opts.base}${path}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${await opts.token()}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
  return {
    root: opts.base.slice(opts.base.indexOf('projects/')),
    async get(path) {
      const res = await call(`${opts.base}/${path}`, {
        headers: { authorization: `Bearer ${await opts.token()}` },
      })
      if (res.status === 404) return null
      if (!res.ok) throw new Error(`get failed: ${String(res.status)}`)
      return (await res.json()) as RestDoc
    },
    async runQuery(structuredQuery) {
      const res = await post(':runQuery', { structuredQuery })
      if (!res.ok) throw new Error(`runQuery failed: ${String(res.status)}`)
      const rows = (await res.json()) as { document?: RestDoc }[]
      return rows.flatMap((r) => (r.document ? [r.document] : []))
    },
    async commit(writes) {
      const res = await post(':commit', { writes })
      if (res.ok) return true
      const text = await res.text()
      if (res.status === 400 && text.includes('FAILED_PRECONDITION')) return false
      // NTF-004: a "must not exist yet" precondition that fails is reported as 409 ALREADY_EXISTS.
      if (res.status === 409 && text.includes('ALREADY_EXISTS')) return false
      throw new Error(`commit failed: ${String(res.status)}`)
    },
  }
}

const HOUR = 3_600_000

export interface ExpiryResult {
  expired: string[]
  /** BKG-013: confirmed bookings whose reschedule request expired (the booking stands; its `<id>_new` hold is freed). */
  movesExpired: string[]
  /** Requests that could not be expired this run (permissions, quota, network): retried next run, and logged. */
  failed: { id: string; error: string }[]
}

/** The moment a parlour date and HH:MM begins, in ms; +Infinity if malformed (so it never caps a deadline). */
function startMs(date: string | undefined, start: string | undefined): number {
  const ms = Date.parse(`${date ?? ''}T${start ?? ''}:00+05:30`)
  return Number.isFinite(ms) ? ms : Number.POSITIVE_INFINITY
}

/**
 * Expires every request whose `createdAt + expiryHours` or visit start (whichever is first, audit finding 2) has passed
 * (an unanswered suggestion: `suggestedAt + expiryHours` or its suggested start, whichever is first) by `now` — the Worker's clock, a server's
 * (V-1). Each one is its own commit: the booking becomes Expired (only if it hasn't changed since it was read,
 * so an answer that just arrived wins) and its hold is removed, reopening the time (C-040). One failure never
 * stops the others.
 */
export async function expireRequests(fs: Firestore, now: Date): Promise<ExpiryResult> {
  const waiting = await fs.runQuery({
    from: [{ collectionId: 'bookings' }],
    // Waiting requests, and suggestions waiting for her answer (BKG-009, C-045).
    where: {
      fieldFilter: {
        field: { fieldPath: 'status' },
        op: 'IN',
        value: { arrayValue: { values: [{ stringValue: 'requested' }, { stringValue: 'suggested' }] } },
      },
    },
  })
  const expired: string[] = []
  const failed: ExpiryResult['failed'] = []
  for (const d of waiting) {
    // A suggestion's time to answer counts from when it was made, and its hold is on the suggested day.
    const suggested = d.fields.status?.stringValue === 'suggested'
    const created = Date.parse((suggested ? d.fields.suggestedAt : d.fields.createdAt)?.timestampValue ?? '')
    const hours = Number(d.fields.expiryHours?.integerValue ?? String(DEFAULT_RULES.requestExpiryHours))
    // A suggestion also ends when its suggested time starts, whichever comes first (BKG-009).
    // A request also ends when its own time starts (audit finding 2).
    const startsAt = suggested
      ? startMs(d.fields.suggestedDate?.stringValue, d.fields.suggestedStart?.stringValue)
      : startMs(d.fields.date?.stringValue, d.fields.start?.stringValue)
    const deadline = Math.min(created + hours * HOUR, startsAt)
    if (!Number.isFinite(created) || deadline > now.getTime()) continue
    const id = d.name.split('/').pop() ?? ''
    const date = (suggested ? d.fields.suggestedDate : d.fields.date)?.stringValue ?? ''
    const writes: unknown[] = [
      {
        update: { name: d.name, fields: { status: { stringValue: 'expired' } } },
        updateMask: { fieldPaths: ['status'] },
        updateTransforms: [{ fieldPath: 'expiredAt', setToServerValue: 'REQUEST_TIME' }],
        currentDocument: { updateTime: d.updateTime },
      },
    ]
    // NTF-001: the customer's bell, in the same commit (one item per booking and kind: notices.ts).
    const customerId = d.fields.customerId?.stringValue ?? ''
    if (/^[A-Za-z0-9_-]+$/.test(customerId))
      writes.push({
        update: {
          name: `${fs.root}/notifications/${customerId}/items/${id}_expired`,
          fields: {
            bookingId: { stringValue: id },
            kind: { stringValue: 'expired' },
            // An unanswered suggestion is about the suggested time, like its *suggested* item.
            date: { stringValue: date },
            start: { stringValue: (suggested ? d.fields.suggestedStart : d.fields.start)?.stringValue ?? '' },
            read: { booleanValue: false },
          },
        },
        updateTransforms: [{ fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }],
      })
    // A field in the mask but not in `fields` is removed: the hold goes, the rest of the day stays.
    if (/^\d{4}-\d{2}-\d{2}$/.test(date))
      writes.push({
        update: { name: `${fs.root}/slots/${date}`, fields: {} },
        updateMask: { fieldPaths: [`holds.\`${id}\``] },
      })
    try {
      if (await fs.commit(writes)) expired.push(id)
    } catch (e) {
      failed.push({ id, error: e instanceof Error ? e.message : 'unknown' })
    }
  }
  // One failing query never loses the requests already expired (their pushes follow from `expired`).
  const movesExpired = await expireReschedules(fs, now, failed).catch((e: unknown) => {
    failed.push({ id: 'reschedules', error: e instanceof Error ? e.message : 'unknown' })
    return []
  })
  return { expired, movesExpired, failed }
}

/**
 * BKG-013 (audit finding 9): a reschedule request the owner did not answer by `requestedAt + expiryHours`, or by the
 * booking's own start, whichever is first, is withdrawn: the booking stays confirmed at its time, `reschedule` goes and
 * the asked time's `<id>_new` hold is freed — so the time reopens and Done / No-show are allowed again.
 */
async function expireReschedules(
  fs: Firestore,
  now: Date,
  failed: ExpiryResult['failed'],
): Promise<string[]> {
  const asking = await fs.runQuery({
    from: [{ collectionId: 'bookings' }],
    // A single-field range on the nested date, as the owner's Requests screen watches them (no composite index).
    where: {
      fieldFilter: {
        field: { fieldPath: 'reschedule.date' },
        op: 'GREATER_THAN',
        value: { stringValue: '' },
      },
    },
  })
  const done: string[] = []
  for (const d of asking) {
    if (d.fields.status?.stringValue !== 'confirmed') continue
    const move = d.fields.reschedule?.mapValue?.fields ?? {}
    const asked = Date.parse(move.requestedAt?.timestampValue ?? '')
    const hours = Number(d.fields.expiryHours?.integerValue ?? String(DEFAULT_RULES.requestExpiryHours))
    const deadline = Math.min(
      asked + hours * HOUR,
      startMs(d.fields.date?.stringValue, d.fields.start?.stringValue),
    )
    if (!Number.isFinite(asked) || deadline > now.getTime()) continue
    const id = d.name.split('/').pop() ?? ''
    const writes: unknown[] = [
      {
        update: { name: d.name, fields: {} },
        updateMask: { fieldPaths: ['reschedule'] },
        currentDocument: { updateTime: d.updateTime },
      },
    ]
    const date = move.date?.stringValue ?? ''
    // Her bell says the asked time wasn't approved, as when the owner keeps the booking (NTF-001: one item per booking
    // and kind), about the asked time — so she doesn't come at it.
    const customerId = d.fields.customerId?.stringValue ?? ''
    if (/^[A-Za-z0-9_-]+$/.test(customerId))
      writes.push({
        update: {
          name: `${fs.root}/notifications/${customerId}/items/${id}_reschedule-declined`,
          fields: {
            bookingId: { stringValue: id },
            kind: { stringValue: 'reschedule-declined' },
            date: { stringValue: date },
            start: { stringValue: move.start?.stringValue ?? '' },
            read: { booleanValue: false },
          },
        },
        updateTransforms: [{ fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }],
      })
    if (/^\d{4}-\d{2}-\d{2}$/.test(date))
      writes.push({
        update: { name: `${fs.root}/slots/${date}`, fields: {} },
        updateMask: { fieldPaths: [`holds.\`${id}_new\``] },
      })
    try {
      if (await fs.commit(writes)) done.push(id)
    } catch (e) {
      failed.push({ id, error: e instanceof Error ? e.message : 'unknown' })
    }
  }
  return done
}
