// NTF-005: appointment reminders, 24 hours and 2 hours before a Confirmed booking, sent by the Worker's cron. Plain
// TypeScript and fetch only, like pushEvents.ts: the Worker imports it and the emulator tests run it.
import { parlourDate } from '../booking/slots'
import { noticeWhen } from '../notifications/notices'
import type { Firestore } from './expireRequests'
import { mapsHref } from './maps'
import type { PushMessage, PushSender } from './pushEvents'

const HOUR = 3_600_000
/**
 * At most this many reminders are delivered per run (each costs a few requests; the Worker's free plan allows 50
 * per run, shared with the expiry job). The rest stay due and go out 5 minutes later.
 */
export const MAX_SENDS_PER_RUN = 8

/** The two reminders and how long before the start each is due (C-071). */
export const REMINDERS = [
  { kind: '24h', before: 24 * HOUR },
  { kind: '2h', before: 2 * HOUR },
] as const
export type ReminderKind = (typeof REMINDERS)[number]['kind']

export interface ReminderBooking {
  id: string
  customerId: string
  date: string
  start: string
  items: { name: string }[]
  /** When it last became Confirmed at this time (confirmed, or moved by a reschedule); null if unknown. */
  since: Date | null
}

/** What the cron reads and writes (as the service account). */
export interface ReminderStore {
  /** Bookings that are Confirmed now, on these days (YYYY-MM-DD). */
  confirmedOn: (dates: string[]) => Promise<ReminderBooking[]>
  parlour: () => Promise<{ name: string; area: string }>
  tokens: (bell: string) => Promise<string[]>
  /** Records that this reminder was sent; false if it already was. */
  claimOnce: (key: string) => Promise<boolean>
  /** Forgets that record, so the next run tries again (nothing reached her phone). */
  release: (key: string) => Promise<void>
}

export interface ReminderResult {
  bookingId: string
  kind: ReminderKind
  sent: number
  /** Still failing after the retry. */
  failed: number
  /** Phones FCM says no longer exist (not retried). */
  gone: number
  error?: string
}

/** The booking's start as an instant: its day and time are the parlour's (Asia/Kolkata, no daylight saving). */
const startOf = (b: Pick<ReminderBooking, 'date' | 'start'>) => Date.parse(`${b.date}T${b.start}:00+05:30`)

/**
 * The reminders due at `now`. Each is due from its time until the next one's (the 2-hour one until the start), so a
 * late run still sends it but nothing is sent after the appointment. One whose time had already passed when the
 * booking became Confirmed at this time is skipped.
 */
export function dueReminders(
  bookings: ReminderBooking[],
  now: Date,
): { booking: ReminderBooking; kind: ReminderKind }[] {
  const due: { booking: ReminderBooking; kind: ReminderKind }[] = []
  const t = now.getTime()
  for (const booking of bookings) {
    const start = startOf(booking)
    if (!Number.isFinite(start)) continue
    REMINDERS.forEach((r, i) => {
      const from = start - r.before
      const until = i + 1 < REMINDERS.length ? start - REMINDERS[i + 1].before : start
      if (t < from || t >= until) return
      if (booking.since && booking.since.getTime() > from) return
      due.push({ booking, kind: r.kind })
    })
  }
  return due
}

/** "Reminder: your appointment is tomorrow" · services · day and time · the parlour; a tap opens the map (C-072). */
export function reminderMessage(
  b: ReminderBooking,
  now: Date,
  parlour: { name: string; area: string },
): PushMessage {
  const services = b.items
    .map((i) => i.name)
    .filter(Boolean)
    .join(', ')
  const place = [parlour.name, parlour.area].filter(Boolean).join(', ')
  return {
    title: `Reminder: your appointment is ${parlourDate(now) === b.date ? 'today' : 'tomorrow'}`,
    body: [services, noticeWhen(b), place].filter(Boolean).join(' · '),
    link: mapsHref(parlour.name, parlour.area),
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
 * One cron run: every due reminder, once each (keyed on the booking's current day and time, so a moved booking
 * never gets the old time's reminder, V-1). Each failed send is retried once; a gone phone is not. If nothing could
 * be delivered — an error, or every send failing — the record is released so the next run tries again.
 */
export async function sendReminders(deps: {
  store: ReminderStore
  sender: PushSender
  now: Date
}): Promise<ReminderResult[]> {
  const { store, sender, now } = deps
  const today = parlourDate(now)
  const tomorrow = parlourDate(new Date(now.getTime() + 24 * HOUR))
  const due = dueReminders(await store.confirmedOn([today, tomorrow]), now)
  if (!due.length) return []
  const parlour = await store.parlour()
  const results: ReminderResult[] = []
  for (const { booking: b, kind } of due) {
    if (results.length >= MAX_SENDS_PER_RUN) break
    const key = `remind_${b.id}_${kind}_${b.date}_${b.start.replace(':', '')}`
    let claimed = false
    try {
      if (!(await store.claimOnce(key))) continue
      claimed = true
      const message = reminderMessage(b, now, parlour)
      let sent = 0
      let failed = 0
      let gone = 0
      for (const token of await store.tokens(b.customerId)) {
        let r = await sendOnce(sender, token, message)
        if (r === 'failed') r = await sendOnce(sender, token, message)
        if (r === 'sent') sent++
        else if (r === 'gone') gone++
        else failed++
      }
      if (sent === 0 && failed > 0) await store.release(key)
      results.push({ bookingId: b.id, kind, sent, failed, gone })
    } catch (e) {
      if (claimed) await store.release(key).catch(() => undefined)
      results.push({
        bookingId: b.id,
        kind,
        sent: 0,
        failed: 0,
        gone: 0,
        error: e instanceof Error ? e.message : 'unknown',
      })
    }
  }
  return results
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
const time = (f: RestFields, k: string) => {
  const t = Date.parse(f[k]?.timestampValue ?? '')
  return Number.isFinite(t) ? t : null
}

/** The store over Firestore REST (the Worker's service account, or the emulator's admin in tests). */
export function restReminderStore(fs: Firestore): ReminderStore {
  return {
    async confirmedOn(dates) {
      const docs = await fs.runQuery({
        from: [{ collectionId: 'bookings' }],
        where: {
          compositeFilter: {
            op: 'AND',
            filters: [
              {
                fieldFilter: {
                  field: { fieldPath: 'status' },
                  op: 'EQUAL',
                  value: { stringValue: 'confirmed' },
                },
              },
              {
                fieldFilter: {
                  field: { fieldPath: 'date' },
                  op: 'IN',
                  value: { arrayValue: { values: dates.map((d) => ({ stringValue: d })) } },
                },
              },
            ],
          },
        },
      })
      return docs.map((d) => {
        const f = d.fields as RestFields
        const items = (f.items?.arrayValue?.values ?? []).map((v) => ({
          name: str((v as { mapValue?: { fields?: RestFields } }).mapValue?.fields ?? {}, 'name'),
        }))
        // The latest of confirming, accepting a suggestion and moving it (an approved reschedule, BKG-013).
        // An accepted suggestion (BKG-009) became Confirmed at `acceptedAt`.
        const times = [time(f, 'confirmedAt'), time(f, 'acceptedAt'), time(f, 'rescheduledAt')].filter(
          (t): t is number => t !== null,
        )
        return {
          id: d.name.split('/').pop() ?? '',
          customerId: str(f, 'customerId'),
          date: str(f, 'date'),
          start: str(f, 'start'),
          items,
          since: times.length ? new Date(Math.max(...times)) : null,
        }
      })
    },
    async parlour() {
      const f = ((await fs.get('settings/parlour'))?.fields ?? {}) as RestFields
      return { name: str(f, 'name'), area: str(f, 'area') }
    },
    async tokens(bell) {
      if (!/^[A-Za-z0-9_-]{1,128}$/.test(bell)) return []
      const d = await fs.get(`pushTokens/${bell}`)
      return Object.keys(((d?.fields ?? {}) as RestFields).tokens?.mapValue?.fields ?? {})
    },
    async claimOnce(key) {
      return fs.commit([
        { update: { name: `${fs.root}/pushSent/${key}`, fields: {} }, currentDocument: { exists: false } },
      ])
    },
    async release(key) {
      await fs.commit([{ delete: `${fs.root}/pushSent/${key}` }])
    },
  }
}
