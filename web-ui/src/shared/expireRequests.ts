// BKG-011: expire booking requests the owner did not answer in time. Runs on the Worker's cron, writing to
// Firestore through its REST API as a service account (so the security rules don't apply here). Only standard
// fetch is used (no dependencies), so the same code runs in the Workers runtime (worker/src/index.ts imports it from
// here), in the web app's emulator tests and end to end. It lives in web-ui so web-ui stays self-contained (its
// scaffold tests copy only this folder); the app itself never imports it. Sign-in is worker/src/serviceAccount.ts.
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
  /** Requests that could not be expired this run (permissions, quota, network): retried next run, and logged. */
  failed: { id: string; error: string }[]
}

/**
 * Expires every request whose `createdAt + expiryHours` has passed (an unanswered suggestion: `suggestedAt + expiryHours`
 * or its suggested start, whichever is first) by `now` — the Worker's clock, a server's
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
    const hours = Number(d.fields.expiryHours?.integerValue ?? '4')
    // A suggestion also ends when its suggested time starts, whichever comes first (BKG-009).
    const startsAt = suggested
      ? Date.parse(
          `${d.fields.suggestedDate?.stringValue ?? ''}T${d.fields.suggestedStart?.stringValue ?? ''}:00+05:30`,
        )
      : Number.POSITIVE_INFINITY
    const deadline = Math.min(
      created + hours * HOUR,
      Number.isFinite(startsAt) ? startsAt : Number.POSITIVE_INFINITY,
    )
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
  return { expired, failed }
}
