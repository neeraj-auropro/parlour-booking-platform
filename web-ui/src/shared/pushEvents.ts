// NTF-004: lock-screen pushes for booking events, decided and sent by the Worker. Plain TypeScript and fetch only (no
// dependencies), so the Worker imports it (worker/src/index.ts) and the emulator tests run it; the web app never does.
// It never holds a key: the Worker hands it a store (read as the service account) and a sender (FCM).
import { bellFor, noticeId, noticeTitle, noticeWhen } from '../notifications/notices'
import type { Firestore } from './expireRequests'

/** The six events that push (AC-1). Done / no-show / reschedules stay in the bell only. */
export const PUSH_KINDS = ['requested', 'confirmed', 'declined', 'suggested', 'cancelled', 'expired'] as const
export type PushKind = (typeof PUSH_KINDS)[number]
const isPushKind = (k: string): k is PushKind => (PUSH_KINDS as readonly string[]).includes(k)

/** How long after the change its push may be asked for (V-1: no replays of old events). */
export const FRESH_MS = 10 * 60_000

export interface StoredBooking {
  customerId: string
  date: string
  start: string
  items: { name: string }[]
  suggestedDate: string
  suggestedStart: string
}

/** What the Worker reads (as the service account). */
/** Who asked for a push: a signed-in user (and when she signed in), or the Worker's own expiry job. */
export type Caller = { uid: string; authTime?: Date } | 'system'

export interface PushStore {
  booking: (id: string) => Promise<StoredBooking | null>
  /** The owner, in a session that "sign out everywhere" hasn't ended (firestore.rules ownerSession). */
  isOwner: (uid: string, authTime?: Date) => Promise<boolean>
  /** The bell item the change wrote (NTF-001), or null. */
  notice: (bell: string, itemId: string) => Promise<{ at: Date } | null>
  /** The phones that bell's person turned notifications on for. */
  tokens: (bell: string) => Promise<string[]>
  /** Records that this event was pushed; false if it already was (V-1: each event pushes once, however often asked). */
  claimOnce: (key: string) => Promise<boolean>
}

export interface PushMessage {
  title: string
  body: string
  /** Opened when she taps it. */
  link: string
}

/** 'gone': FCM says the phone no longer exists (unregistered) — not retried. */
export interface PushSender {
  send: (token: string, message: PushMessage) => Promise<'sent' | 'gone' | 'failed'>
}

export type PushResult =
  { status: 'refused'; reason: string } | { status: 'done'; sent: number; failed: number }

/** The text: the bell's title; the services, day and time (the suggested ones for a suggestion). */
export function pushMessage(bookingId: string, kind: PushKind, b: StoredBooking): PushMessage {
  const when =
    kind === 'suggested' && b.suggestedDate
      ? noticeWhen({ date: b.suggestedDate, start: b.suggestedStart })
      : noticeWhen(b)
  const services = b.items
    .map((i) => i.name)
    .filter(Boolean)
    .join(', ')
  return {
    title: noticeTitle(kind),
    body: [services, when].filter(Boolean).join(' · '),
    link: bellFor(kind, b.customerId) === 'owner' ? `/owner/booking/${bookingId}` : `/booking/${bookingId}`,
  }
}

async function sendOnce(sender: PushSender, token: string, m: PushMessage) {
  try {
    return await sender.send(token, m)
  } catch {
    return 'failed' as const
  }
}

/**
 * One booking event's push. `caller` is the signed-in user who asked (her app or the owner's), or 'system' (the
 * Worker's own expiry job). Refused — nothing sent — unless the kind pushes, the booking exists, the caller is its
 * customer or the owner, and the change's bell item exists and is fresh (V-1). Each failed send is retried once (AC-2).
 */
export async function pushEvent(
  deps: { store: PushStore; sender: PushSender; now: Date },
  caller: Caller,
  bookingId: string,
  kind: string,
): Promise<PushResult> {
  if (!isPushKind(kind)) return { status: 'refused', reason: 'kind' }
  // Expiry happens on the Worker; no app may claim it.
  if ((kind === 'expired') !== (caller === 'system')) return { status: 'refused', reason: 'caller' }
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(bookingId)) return { status: 'refused', reason: 'booking' }
  const b = await deps.store.booking(bookingId)
  if (!b) return { status: 'refused', reason: 'booking' }
  if (
    caller !== 'system' &&
    caller.uid !== b.customerId &&
    !(await deps.store.isOwner(caller.uid, caller.authTime))
  )
    return { status: 'refused', reason: 'caller' }
  const bell = bellFor(kind, b.customerId)
  const notice = await deps.store.notice(bell, noticeId(bookingId, kind))
  if (!notice || deps.now.getTime() - notice.at.getTime() > FRESH_MS)
    return { status: 'refused', reason: 'stale' }
  // Once per event: keyed on the bell item and its time, so a later change of the same kind (a new item time) pushes
  // again, but repeating the call for the same change sends nothing.
  const key = `${bell}_${noticeId(bookingId, kind)}_${String(notice.at.getTime())}`
  if (!(await deps.store.claimOnce(key))) return { status: 'refused', reason: 'duplicate' }
  const message = pushMessage(bookingId, kind, b)
  let sent = 0
  let failed = 0
  for (const token of await deps.store.tokens(bell)) {
    let r = await sendOnce(deps.sender, token, message)
    if (r === 'failed') r = await sendOnce(deps.sender, token, message)
    if (r === 'sent') sent++
    else failed++
  }
  return { status: 'done', sent, failed }
}

interface RestFields {
  [k: string]:
    | {
        stringValue?: string
        timestampValue?: string
        arrayValue?: { values?: unknown[] }
        mapValue?: { fields?: RestFields }
      }
    | undefined
}
const str = (f: RestFields, k: string) => f[k]?.stringValue ?? ''

/** The store over Firestore REST (the Worker's service account, or the emulator's admin in tests). */
export function restPushStore(fs: Firestore): PushStore {
  return {
    async booking(id) {
      const d = await fs.get(`bookings/${id}`)
      if (!d) return null
      const f = d.fields as RestFields
      const items = (f.items?.arrayValue?.values ?? []).map((v) => ({
        name: str((v as { mapValue?: { fields?: RestFields } }).mapValue?.fields ?? {}, 'name'),
      }))
      return {
        customerId: str(f, 'customerId'),
        date: str(f, 'date'),
        start: str(f, 'start'),
        items,
        suggestedDate: str(f, 'suggestedDate'),
        suggestedStart: str(f, 'suggestedStart'),
      }
    },
    async isOwner(uid, authTime) {
      if (!/^[A-Za-z0-9_-]{1,128}$/.test(uid)) return false
      const f = ((await fs.get(`users/${uid}`))?.fields ?? {}) as RestFields
      if (str(f, 'role') !== 'owner') return false
      // As the rules' ownerSession: after "sign out everywhere" only a sign-in later than it counts (ACC-001).
      const cut = f.sessionsValidAfter?.timestampValue
      if (cut === undefined) return true
      return authTime !== undefined && authTime.getTime() > Date.parse(cut)
    },
    async notice(bell, itemId) {
      const d = await fs.get(`notifications/${bell}/items/${itemId}`)
      const at = Date.parse(((d?.fields ?? {}) as RestFields).at?.timestampValue ?? '')
      return d && Number.isFinite(at) ? { at: new Date(at) } : null
    },
    async claimOnce(key) {
      // Created only if it doesn't exist yet: Firestore refuses the second (precondition failed, so false).
      return fs.commit([
        { update: { name: `${fs.root}/pushSent/${key}`, fields: {} }, currentDocument: { exists: false } },
      ])
    },
    async tokens(bell) {
      const d = await fs.get(`pushTokens/${bell}`)
      return Object.keys(((d?.fields ?? {}) as RestFields).tokens?.mapValue?.fields ?? {})
    },
  }
}
