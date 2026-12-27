// NTF-006: the owner's morning summary, sent by the Worker's cron at 08:00 parlour time on an open day.
import { exportPKCS8, generateKeyPair } from 'jose'
import { describe, expect, it, vi } from 'vitest'
import type { Block } from '../../web-ui/src/booking/blocks'
import type { WeekHours } from '../../web-ui/src/booking/slots'
import type { Firestore } from '../../web-ui/src/shared/expireRequests'
import {
  restSummaryStore,
  sendMorningSummary,
  summaryDue,
  summaryMessage,
  type SummaryStore,
} from '../../web-ui/src/shared/morningSummary'
import type { PushMessage, PushSender } from '../../web-ui/src/shared/pushEvents'

/** Wed 30 Dec 2026 in Asia/Kolkata. */
const DATE = '2026-12-30'
const at = (hhmm: string, date = DATE) => new Date(`${date}T${hhmm}:00+05:30`)
const OPEN = { open: '10:00', close: '20:00' }
const HOURS: WeekHours = { mon: OPEN, tue: OPEN, wed: OPEN, thu: OPEN, fri: OPEN, sat: OPEN, sun: OPEN }

function world(opts: { hours?: WeekHours; blocks?: Block[]; bookings?: number; requests?: number } = {}) {
  const claimed = new Set<string>()
  const calls: string[] = []
  const store: SummaryStore = {
    day: () => {
      calls.push('day')
      return Promise.resolve({ hours: opts.hours ?? HOURS, blocks: opts.blocks ?? [] })
    },
    counts: (date) => {
      calls.push(`counts ${date}`)
      return Promise.resolve({ bookings: opts.bookings ?? 3, requests: opts.requests ?? 2 })
    },
    tokens: (bell) => Promise.resolve(bell === 'owner' ? ['owner-phone'] : []),
    claimOnce: (key) => {
      calls.push(`claim ${key}`)
      return Promise.resolve(claimed.has(key) ? false : (claimed.add(key), true))
    },
    release: (key) => {
      claimed.delete(key)
      return Promise.resolve()
    },
  }
  return { store, calls, claimed }
}
const recorder = (answers: ('sent' | 'gone' | 'failed')[] = []) => {
  const sent: { token: string; m: PushMessage }[] = []
  const sender: PushSender = {
    send: (token, m) => {
      sent.push({ token, m })
      return Promise.resolve(answers.shift() ?? 'sent')
    },
  }
  return { sent, sender }
}

describe('NTF-006 morning summary', () => {
  it('AC-1: at 08:00 on an open day the owner gets the count of bookings and pending requests, once', async () => {
    const { store, calls } = world()
    const { sent, sender } = recorder()
    expect(await sendMorningSummary({ store, sender, now: at('08:00') })).toEqual({
      date: DATE,
      bookings: 3,
      requests: 2,
      sent: 1,
      failed: 0,
      gone: 0,
    })
    expect(sent).toEqual([
      {
        token: 'owner-phone',
        m: {
          title: 'Good morning: your day at the parlour',
          body: '3 bookings today · 2 requests waiting for your answer',
          link: '/owner',
        },
      },
    ])
    expect(calls).toContain(`counts ${DATE}`)
    // Later runs that morning send nothing, and stop after the one once-only check.
    calls.length = 0
    expect(await sendMorningSummary({ store, sender, now: at('08:05') })).toBeNull()
    expect(await sendMorningSummary({ store, sender, now: at('11:00') })).toBeNull()
    expect(calls).toEqual([`claim summary_${DATE}`, `claim summary_${DATE}`])
    expect(sent).toHaveLength(1)
    // The next open day gets its own.
    expect(await sendMorningSummary({ store, sender, now: at('08:00', '2026-12-31') })).toMatchObject({
      date: '2026-12-31',
      sent: 1,
    })
  })

  it('AC-1: due from 08:00 until noon in the parlour timezone, whatever the server clock zone', () => {
    expect(summaryDue(at('07:59'))).toBeNull()
    expect(summaryDue(at('08:00'))).toBe(DATE)
    expect(summaryDue(at('11:59'))).toBe(DATE)
    expect(summaryDue(at('12:00'))).toBeNull()
    expect(summaryDue(at('23:00'))).toBeNull()
    // 02:30 UTC is 08:00 in Kolkata.
    expect(summaryDue(new Date('2026-12-30T02:30:00Z'))).toBe(DATE)
    expect(summaryDue(new Date('2026-12-30T08:00:00Z'))).toBeNull()
  })

  it('AC-1: nothing before 08:00 or after noon, and nothing is even read', async () => {
    const { store, calls } = world()
    const { sent, sender } = recorder()
    expect(await sendMorningSummary({ store, sender, now: at('07:55') })).toBeNull()
    expect(await sendMorningSummary({ store, sender, now: at('12:05') })).toBeNull()
    expect(calls).toEqual([])
    expect(sent).toEqual([])
  })

  it('AC-1: a weekly day off or a whole-day block is not an open day; a few closed hours still are', async () => {
    const off = world({ hours: { ...HOURS, wed: null } })
    const rec = recorder()
    expect(await sendMorningSummary({ store: off.store, sender: rec.sender, now: at('08:00') })).toEqual({
      date: DATE,
      closed: true,
    })
    expect(await sendMorningSummary({ store: off.store, sender: rec.sender, now: at('08:05') })).toBeNull()
    const holiday: Block = {
      id: 'h',
      from: '2026-12-29',
      to: '2026-12-31',
      start: null,
      end: null,
      reason: 'Holiday',
    }
    const blocked = world({ blocks: [holiday] })
    expect(await sendMorningSummary({ store: blocked.store, sender: rec.sender, now: at('08:00') })).toEqual({
      date: DATE,
      closed: true,
    })
    expect(rec.sent).toEqual([])
    expect(off.calls.some((c) => c.startsWith('counts'))).toBe(false)
    const hours: Block = { id: 'x', from: DATE, to: DATE, start: '14:00', end: '15:00', reason: '' }
    const partly = world({ blocks: [hours] })
    expect(
      await sendMorningSummary({ store: partly.store, sender: rec.sender, now: at('08:00') }),
    ).toMatchObject({ sent: 1 })
  })

  it('AC-1: the counts read naturally for one and for none', () => {
    expect(summaryMessage({ bookings: 1, requests: 1 }).body).toBe(
      '1 booking today · 1 request waiting for your answer',
    )
    expect(summaryMessage({ bookings: 0, requests: 0 }).body).toBe('No bookings today · No requests waiting')
    expect(summaryMessage({ bookings: 5, requests: 0 }).body).toBe('5 bookings today · No requests waiting')
  })

  it('AC-1: a failed send is retried once and again next run; a gone phone is not; errors are retried', async () => {
    const { store } = world()
    const retry = recorder(['failed', 'failed'])
    expect(await sendMorningSummary({ store, sender: retry.sender, now: at('08:00') })).toEqual({
      date: DATE,
      bookings: 3,
      requests: 2,
      sent: 0,
      failed: 1,
      gone: 0,
    })
    expect(retry.sent).toHaveLength(2)
    expect(await sendMorningSummary({ store, sender: retry.sender, now: at('08:05') })).toMatchObject({
      sent: 1,
    })
    expect(await sendMorningSummary({ store, sender: retry.sender, now: at('08:10') })).toBeNull()

    const goneWorld = world()
    const gone = recorder(['gone'])
    expect(
      await sendMorningSummary({ store: goneWorld.store, sender: gone.sender, now: at('08:00') }),
    ).toMatchObject({ sent: 0, failed: 0, gone: 1 })
    expect(
      await sendMorningSummary({ store: goneWorld.store, sender: gone.sender, now: at('08:05') }),
    ).toBeNull()
    expect(gone.sent).toHaveLength(1)

    const broken = world()
    const ok = recorder()
    const failing = { ...broken.store, counts: () => Promise.reject(new Error('quota')) }
    expect(await sendMorningSummary({ store: failing, sender: ok.sender, now: at('08:00') })).toEqual({
      date: DATE,
      bookings: 0,
      requests: 0,
      sent: 0,
      failed: 0,
      gone: 0,
      error: 'quota',
    })
    expect(
      await sendMorningSummary({ store: broken.store, sender: ok.sender, now: at('08:05') }),
    ).toMatchObject({
      sent: 1,
    })
  })
})

describe('NTF-006 edge cases', () => {
  it('AC-1: with no phone registered nothing is sent and nothing is retried (turning notifications on is CX-013)', async () => {
    const { store, claimed } = world()
    const noPhones = { ...store, tokens: () => Promise.resolve([]) }
    const { sent, sender } = recorder()
    expect(await sendMorningSummary({ store: noPhones, sender, now: at('08:00') })).toEqual({
      date: DATE,
      bookings: 3,
      requests: 2,
      sent: 0,
      failed: 0,
      gone: 0,
    })
    expect(claimed.has(`summary_${DATE}`)).toBe(true)
    expect(await sendMorningSummary({ store: noPhones, sender, now: at('08:05') })).toBeNull()
    expect(sent).toEqual([])
  })

  it('AC-1: before the owner sets her hours (no settings/parlour) every day reads as closed, as on the booking screens', async () => {
    const fs: Firestore = {
      root: 'projects/p/databases/(default)/documents',
      get: () => Promise.resolve(null),
      runQuery: () => Promise.resolve([]),
      commit: () => Promise.resolve(true),
    }
    const { sent, sender } = recorder()
    expect(await sendMorningSummary({ store: restSummaryStore(fs), sender, now: at('08:00') })).toEqual({
      date: DATE,
      closed: true,
    })
    expect(sent).toEqual([])
  })
})

describe('NTF-006 in the Worker cron', () => {
  it('AC-1: one cron run signs in once for all three jobs (the free plan allows 50 requests per run)', async () => {
    const { privateKey } = await generateKeyPair('RS256', { extractable: true })
    const sa = { client_email: 'cron@p.iam.gserviceaccount.com', private_key: await exportPKCS8(privateKey) }
    const seen: string[] = []
    vi.stubGlobal('fetch', (async (input: RequestInfo | URL) => {
      const url = String(input)
      seen.push(url)
      if (url === 'https://oauth2.googleapis.com/token')
        return new Response(JSON.stringify({ access_token: 'access-1', expires_in: 3600 }))
      if (url.endsWith(':runQuery')) return new Response('[]')
      if (url.endsWith(':commit')) return new Response('{}')
      return new Response('{}', { status: 404 })
    }) as typeof fetch)
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(at('08:00'))
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined)
    try {
      const { default: worker } = await import('../src/index')
      const jobs: Promise<unknown>[] = []
      worker.scheduled(
        null,
        { FIREBASE_PROJECT_ID: 'p', FIREBASE_SERVICE_ACCOUNT: JSON.stringify(sa) },
        { waitUntil: (p) => jobs.push(p) },
      )
      await Promise.all(jobs)
      expect(jobs).toHaveLength(3)
      expect(seen.filter((u) => u === 'https://oauth2.googleapis.com/token')).toHaveLength(1)
      // The summary ran too: it claimed today's record, then found no opening hours (closed).
      expect(log).toHaveBeenCalledWith(`summary ${DATE}: closed today`)
    } finally {
      log.mockRestore()
      vi.useRealTimers()
      vi.unstubAllGlobals()
    }
  })

  it('AC-1: the cron runs the summary; failures and errors are logged, never a phone token', async () => {
    const { runMorningSummary } = await import('../src/index')
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      const failing = recorder(['failed', 'failed'])
      const env = { FIREBASE_PROJECT_ID: 'demo-parlour' }
      expect(
        await runMorningSummary(env, fetch, { store: world().store, sender: failing.sender }, at('08:00')),
      ).toEqual({ date: DATE, bookings: 3, requests: 2, sent: 0, failed: 1, gone: 0 })
      expect(errors).toHaveBeenCalledWith(
        `summary ${DATE}: 0 sent, 1 failed after retry, 0 phone(s) no longer registered`,
      )
      const w = world()
      await runMorningSummary(
        env,
        fetch,
        { store: { ...w.store, tokens: () => Promise.reject(new Error('quota')) }, sender: failing.sender },
        at('08:00'),
      )
      expect(errors).toHaveBeenCalledWith(`summary ${DATE}: error quota`)
      expect(JSON.stringify(errors.mock.calls)).not.toContain('owner-phone')
    } finally {
      errors.mockRestore()
    }
  })

  it('AC-1: without the service account (or emulator) the summary says it is not configured, never guess', async () => {
    const { runMorningSummary } = await import('../src/index')
    expect(await runMorningSummary({ FIREBASE_PROJECT_ID: 'demo-parlour' })).toBe('not configured')
  })
})
