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
 * per run, shared with the expiry job). The rest stay due and go out on the next run.
 */
export const MAX_SENDS_PER_RUN = 8
/** A reminder that reached no phone is tried again on each run for this long after its time, then given up (C-090). */
export const RETRY_FOR = HOUR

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

/** Booking starts on one day (YYYY-MM-DD): later than `after` and up to `upTo` ("HH:MM"; `after` '' = from midnight). */
export interface StartRange {
  date: string
  after: string
  upTo: string
}

/** What the cron reads and writes (as the service account). */
export interface ReminderStore {
  /** Bookings that are Confirmed now and start in one of these ranges. */
  confirmedStarting: (ranges: StartRange[]) => Promise<ReminderBooking[]>
  /** Reminder times up to this instant have been dealt with (null before the first run). */
  cursor: () => Promise<Date | null>
  setCursor: (upTo: Date) => Promise<void>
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

const MINUTE = 60_000
/** India is UTC+05:30 all year. */
const IST = 5.5 * HOUR
const before = (kind: ReminderKind) => (kind === '24h' ? 24 * HOUR : 2 * HOUR)

/** An instant as the parlour's day and time, to the minute (rounded down). */
function local(t: number): { date: string; time: string } {
  const iso = new Date(Math.floor((t + IST) / MINUTE) * MINUTE).toISOString()
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) }
}
const nextDay = (date: string) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + 24 * HOUR).toISOString().slice(0, 10)

/** Booking starts after `lo` and up to `hi` (instants) as day ranges; starts are whole minutes, so minutes suffice. */
export function startRanges(lo: number, hi: number): StartRange[] {
  if (!(hi > lo)) return []
  const to = local(hi)
  const ranges: StartRange[] = []
  let { date, time: after } = local(lo)
  while (date < to.date) {
    if (after < '23:59') ranges.push({ date, after, upTo: '23:59' })
    date = nextDay(date)
    after = ''
  }
  if (after < to.time) ranges.push({ date, after, upTo: to.time })
  return ranges
}

/**
 * The starts whose reminder time came after `cursor` and by `now` (audit 29 Dec, finding 6): a run reads only those,
 * never every booking of today and tomorrow again. Never further back than a reminder stays due, so the first run (no
 * cursor) and a run after an outage still send what is due — as before (C-071).
 */
export function reminderRanges(cursor: Date | null, now: Date): StartRange[] {
  const t = now.getTime()
  return REMINDERS.flatMap((r, i) => {
    const dueFor = r.before - (i + 1 < REMINDERS.length ? REMINDERS[i + 1].before : 0)
    const from = Math.max(cursor?.getTime() ?? -Infinity, t - dueFor)
    return startRanges(from + r.before, t + r.before)
  })
}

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
  const due = dueReminders(await store.confirmedStarting(reminderRanges(await store.cursor(), now)), now)
  // A reminder not dealt with in this run holds the cursor at its time, so the next run reads it again; every other
  // booking read now is never read again for it. Over the per-run limit: held until sent. Nothing reached her phone
  // (or an error): held for RETRY_FOR after its time, then given up, so one broken phone can't keep every run
  // re-reading the day (C-090).
  let upTo = now.getTime()
  const hold = (b: ReminderBooking, kind: ReminderKind) => {
    upTo = Math.min(upTo, startOf(b) - before(kind) - 1)
  }
  const retry = (b: ReminderBooking, kind: ReminderKind) => {
    if (now.getTime() - (startOf(b) - before(kind)) < RETRY_FOR) hold(b, kind)
  }
  // If the cursor can't be saved, the next run reads the same window again; the once-only records stop repeats.
  const save = (at: Date) => store.setCursor(at).catch(() => undefined)
  if (!due.length) {
    await save(now)
    return []
  }
  const parlour = await store.parlour()
  const results: ReminderResult[] = []
  for (const { booking: b, kind } of due) {
    if (results.length >= MAX_SENDS_PER_RUN) {
      hold(b, kind)
      continue
    }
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
      if (sent === 0 && failed > 0) {
        await store.release(key)
        retry(b, kind)
      }
      results.push({ bookingId: b.id, kind, sent, failed, gone })
    } catch (e) {
      if (claimed) await store.release(key).catch(() => undefined)
      retry(b, kind)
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
  await save(new Date(upTo))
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

/** Where the reminder job keeps its cursor (the service account only; the rules give the app no access). */
const CURSOR = 'jobs/reminders'

/** A booking document over REST as the reminder job needs it. */
const toBooking = (d: { name: string; fields?: unknown }): ReminderBooking => {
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
}

/** The store over Firestore REST (the Worker's service account, or the emulator's admin in tests). */
export function restReminderStore(fs: Firestore): ReminderStore {
  return {
    async confirmedStarting(ranges) {
      const eq = (fieldPath: string, value: string) => ({
        fieldFilter: { field: { fieldPath }, op: 'EQUAL', value: { stringValue: value } },
      })
      const cmp = (op: string, value: string) => ({
        fieldFilter: { field: { fieldPath: 'start' }, op, value: { stringValue: value } },
      })
      // One query per day: Confirmed, that day, starting in the range (index: status, date, start).
      const days = await Promise.all(
        ranges.map((r) =>
          fs.runQuery({
            from: [{ collectionId: 'bookings' }],
            where: {
              compositeFilter: {
                op: 'AND',
                filters: [
                  eq('status', 'confirmed'),
                  eq('date', r.date),
                  cmp('GREATER_THAN', r.after),
                  cmp('LESS_THAN_OR_EQUAL', r.upTo),
                ],
              },
            },
          }),
        ),
      )
      const byId = new Map(days.flat().map((d) => [d.name, d]))
      return [...byId.values()].map(toBooking)
    },
    async cursor() {
      const at = Date.parse((await fs.get(CURSOR))?.fields.upTo?.timestampValue ?? '')
      return Number.isFinite(at) ? new Date(at) : null
    },
    async setCursor(upTo) {
      await fs.commit([
        {
          update: { name: `${fs.root}/${CURSOR}`, fields: { upTo: { timestampValue: upTo.toISOString() } } },
        },
      ])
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
