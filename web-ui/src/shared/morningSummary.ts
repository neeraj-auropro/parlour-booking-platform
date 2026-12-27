// NTF-006: the owner's morning summary, sent by the Worker's cron at 08:00 parlour time on an open day. Plain
// TypeScript and fetch only, like reminders.ts: the Worker imports it and the emulator tests run it.
import { dayClosure, type Block } from '../booking/blocks'
import { readSettings } from '../booking/readSettings'
import { dayOf, parlourDate, type WeekHours } from '../booking/slots'
import { blocksQuery, readBlock } from './blocksRest'
import type { Firestore } from './expireRequests'
import type { PushMessage, PushSender } from './pushEvents'
import { fromRest } from './restValues'

/** The summary is due from 08:00 until noon, parlour time (C-073): a late run still sends it, a stale one never. */
export const SUMMARY_FROM = '08:00'
export const SUMMARY_UNTIL = '12:00'

/** What the cron reads and writes (as the service account). */
export interface SummaryStore {
  /** Opening hours and the blocks that end today or later (SET-006, SET-008). */
  day: (date: string) => Promise<{ hours: WeekHours; blocks: Block[] }>
  /** Confirmed bookings on this day, and bookings still waiting for her answer (any day). */
  counts: (date: string) => Promise<{ bookings: number; requests: number }>
  tokens: (bell: string) => Promise<string[]>
  /** Records that today's summary was handled; false if it already was. */
  claimOnce: (key: string) => Promise<boolean>
  /** Forgets that record, so the next run tries again (nothing reached her phone). */
  release: (key: string) => Promise<void>
}

export type SummaryResult =
  | { date: string; closed: true }
  | {
      date: string
      bookings: number
      requests: number
      sent: number
      /** Still failing after the retry. */
      failed: number
      /** Phones FCM says no longer exist (not retried). */
      gone: number
      error?: string
    }

/** The parlour time of day, "HH:MM" (Asia/Kolkata is UTC+05:30 all year). */
function parlourClock(now: Date): string {
  return new Date(now.getTime() + 330 * 60_000).toISOString().slice(11, 16)
}

/** Today's parlour date if the summary is due at `now`, else null. */
export function summaryDue(now: Date): string | null {
  const t = parlourClock(now)
  return t >= SUMMARY_FROM && t < SUMMARY_UNTIL ? parlourDate(now) : null
}

/** An open day has opening hours (not the weekly day off) and no whole-day block; closed hours don't matter. */
export function isOpenDay(date: string, day: { hours: WeekHours; blocks: readonly Block[] }): boolean {
  return day.hours[dayOf(date)] !== null && dayClosure(date, day.blocks) === null
}

const count = (n: number, one: string, many: string, none: string) =>
  n === 0 ? none : `${String(n)} ${n === 1 ? one : many}`

/** "3 bookings today · 2 requests waiting for your answer"; a tap opens her Today screen (C-073). */
export function summaryMessage(c: { bookings: number; requests: number }): PushMessage {
  return {
    title: 'Good morning: your day at the parlour',
    body: [
      count(c.bookings, 'booking today', 'bookings today', 'No bookings today'),
      count(
        c.requests,
        'request waiting for your answer',
        'requests waiting for your answer',
        'No requests waiting',
      ),
    ].join(' · '),
    link: '/owner',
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
 * One cron run. Outside 08:00–12:00 it reads nothing. Otherwise it records today's summary once (later runs stop
 * there), and on an open day sends the owner the counts. Each failed send is retried once; a gone phone is not. If
 * nothing could be delivered (an error, or every send failing) the record is released so the next run tries again.
 * Returns null when nothing was due.
 */
export async function sendMorningSummary(deps: {
  store: SummaryStore
  sender: PushSender
  now: Date
}): Promise<SummaryResult | null> {
  const { store, sender, now } = deps
  const date = summaryDue(now)
  if (!date) return null
  const key = `summary_${date}`
  if (!(await store.claimOnce(key))) return null
  let counts = { bookings: 0, requests: 0 }
  try {
    if (!isOpenDay(date, await store.day(date))) return { date, closed: true }
    counts = await store.counts(date)
    const message = summaryMessage(counts)
    let sent = 0
    let failed = 0
    let gone = 0
    for (const token of await store.tokens('owner')) {
      let r = await sendOnce(sender, token, message)
      if (r === 'failed') r = await sendOnce(sender, token, message)
      if (r === 'sent') sent++
      else if (r === 'gone') gone++
      else failed++
    }
    if (sent === 0 && failed > 0) await store.release(key)
    return { date, ...counts, sent, failed, gone }
  } catch (e) {
    await store.release(key).catch(() => undefined)
    return {
      date,
      ...counts,
      sent: 0,
      failed: 0,
      gone: 0,
      error: e instanceof Error ? e.message : 'unknown',
    }
  }
}

const eq = (field: string, value: string) => ({
  fieldFilter: { field: { fieldPath: field }, op: 'EQUAL', value: { stringValue: value } },
})
/** Only the document names come back: the summary needs counts, not bookings. */
const NAMES_ONLY = { fields: [{ fieldPath: '__name__' }] }

/** The store over Firestore REST (the Worker's service account, or the emulator's admin in tests). */
export function restSummaryStore(fs: Firestore): SummaryStore {
  return {
    async day(date) {
      const settings = fromRest((await fs.get('settings/parlour'))?.fields ?? {})
      const { hours } = readSettings((f) => settings[f])
      const blocks = (await fs.runQuery(blocksQuery(date).structuredQuery)).map(readBlock)
      return { hours, blocks }
    },
    async counts(date) {
      const [bookings, requests] = await Promise.all([
        fs.runQuery({
          select: NAMES_ONLY,
          from: [{ collectionId: 'bookings' }],
          where: { compositeFilter: { op: 'AND', filters: [eq('status', 'confirmed'), eq('date', date)] } },
        }),
        fs.runQuery({
          select: NAMES_ONLY,
          from: [{ collectionId: 'bookings' }],
          where: eq('status', 'requested'),
        }),
      ])
      return { bookings: bookings.length, requests: requests.length }
    },
    async tokens(bell) {
      if (!/^[A-Za-z0-9_-]{1,128}$/.test(bell)) return []
      const tokens = fromRest((await fs.get(`pushTokens/${bell}`))?.fields ?? {}).tokens
      return tokens && typeof tokens === 'object' ? Object.keys(tokens) : []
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
