// BKG-011: expire booking requests the owner did not answer in time. Runs on the Worker's cron, writing to
// Firestore through its REST API as a service account (so the security rules don't apply here). Only standard
// fetch and jose are used, so the same code runs in the Workers runtime, in Node tests and against the emulator.
import { importPKCS8, SignJWT } from 'jose'

/** The two Firestore REST calls the job needs. */
export interface Firestore {
  /** Documents of a structured query (each with name, fields, updateTime). */
  runQuery: (structuredQuery: unknown) => Promise<RestDoc[]>
  /** One atomic commit: true if applied, false if a precondition failed (it changed meanwhile); throws otherwise. */
  commit: (writes: unknown[]) => Promise<boolean>
  /** "projects/…/databases/(default)/documents": the prefix of every document name. */
  root: string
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
 * Expires every request whose `createdAt + expiryHours` has passed by `now` — the Worker's clock, a server's
 * (V-1). Each one is its own commit: the booking becomes Expired (only if it hasn't changed since it was read,
 * so an answer that just arrived wins) and its hold is removed, reopening the time (C-040). One failure never
 * stops the others.
 */
export async function expireRequests(fs: Firestore, now: Date): Promise<ExpiryResult> {
  const waiting = await fs.runQuery({
    from: [{ collectionId: 'bookings' }],
    where: {
      fieldFilter: { field: { fieldPath: 'status' }, op: 'EQUAL', value: { stringValue: 'requested' } },
    },
  })
  const expired: string[] = []
  const failed: ExpiryResult['failed'] = []
  for (const d of waiting) {
    const created = Date.parse(d.fields.createdAt?.timestampValue ?? '')
    const hours = Number(d.fields.expiryHours?.integerValue ?? '4')
    if (!Number.isFinite(created) || created + hours * HOUR > now.getTime()) continue
    const id = d.name.split('/').pop() ?? ''
    const date = d.fields.date?.stringValue ?? ''
    const writes: unknown[] = [
      {
        update: { name: d.name, fields: { status: { stringValue: 'expired' } } },
        updateMask: { fieldPaths: ['status'] },
        updateTransforms: [{ fieldPath: 'expiredAt', setToServerValue: 'REQUEST_TIME' }],
        currentDocument: { updateTime: d.updateTime },
      },
    ]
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

/**
 * An OAuth access token for a service account (its JSON key, as stored in the Worker secret), with access to
 * Firestore only. Google's documented JWT-bearer flow.
 */
export async function serviceAccountToken(json: string, fetcher: typeof fetch = fetch): Promise<string> {
  let sa: { client_email: string; private_key: string }
  try {
    sa = JSON.parse(json) as typeof sa
  } catch {
    // Never echo any part of the secret.
    throw new Error('service account JSON invalid')
  }
  const key = await importPKCS8(sa.private_key, 'RS256')
  const assertion = await new SignJWT({ scope: 'https://www.googleapis.com/auth/datastore' })
    .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
    .setIssuer(sa.client_email)
    .setAudience('https://oauth2.googleapis.com/token')
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(key)
  const res = await fetcher('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }).toString(),
  })
  if (!res.ok) throw new Error(`token request failed: ${String(res.status)}`)
  return ((await res.json()) as { access_token: string }).access_token
}
