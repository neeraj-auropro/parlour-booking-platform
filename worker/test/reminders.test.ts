// NTF-005: appointment reminders, sent by the Worker's cron 24 hours and 2 hours before a Confirmed booking.
import { describe, expect, it, vi } from 'vitest'
import type { PushMessage, PushSender } from '../../web-ui/src/shared/pushEvents'
import {
  dueReminders,
  sendReminders,
  startRanges,
  type ReminderBooking,
  type ReminderStore,
  type StartRange,
} from '../../web-ui/src/shared/reminders'

const HOUR = 3_600_000
/** Wed 30 Dec 2026, 16:30 in Asia/Kolkata. */
const START = new Date('2026-12-30T16:30:00+05:30')
const at = (hoursBefore: number) => new Date(START.getTime() - hoursBefore * HOUR)
const MAP = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent('Parlour, Your area')}`

const BOOKING: ReminderBooking = {
  id: 'b1',
  customerId: 'cust-1',
  date: '2026-12-30',
  start: '16:30',
  items: [{ name: 'Fruit facial' }],
  since: new Date('2026-12-26T10:00:00+05:30'),
}

function world(bookings: ReminderBooking[] = [BOOKING]) {
  const claimed = new Set<string>()
  const asked: StartRange[][] = []
  let cursor: Date | null = null
  const store: ReminderStore = {
    confirmedStarting: (ranges) => {
      asked.push(ranges)
      return Promise.resolve(
        bookings.filter((b) =>
          ranges.some((r) => r.date === b.date && b.start > r.after && b.start <= r.upTo),
        ),
      )
    },
    cursor: () => Promise.resolve(cursor),
    setCursor: (upTo) => {
      cursor = upTo
      return Promise.resolve()
    },
    parlour: () => Promise.resolve({ name: 'Parlour', area: 'Your area' }),
    tokens: (bell) => Promise.resolve(bell === 'cust-1' ? ['her-phone'] : []),
    claimOnce: (key) => Promise.resolve(claimed.has(key) ? false : (claimed.add(key), true)),
    release: (key) => {
      claimed.delete(key)
      return Promise.resolve()
    },
  }
  return { store, asked, claimed, cursor: () => cursor }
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

describe('NTF-005 reminders', () => {
  it('AC-1: the day before, her phone gets a reminder with the address and a map link — once', async () => {
    const { store, asked } = world()
    const { sent, sender } = recorder()
    const now = at(24)
    expect(await sendReminders({ store, sender, now })).toEqual([
      { bookingId: 'b1', kind: '24h', sent: 1, failed: 0, gone: 0 },
    ])
    expect(sent).toEqual([
      {
        token: 'her-phone',
        m: {
          title: 'Reminder: your appointment is tomorrow',
          body: 'Fruit facial · Wed 30 Dec · 4:30 PM · Parlour, Your area',
          link: MAP,
        },
      },
    ])
    // Today and tomorrow in the parlour's time zone.
    // Only the starts whose reminder time has come (first run: as far back as each reminder stays due), not every
    // booking of today and tomorrow (audit 29 Dec, finding 6).
    expect(asked[0]).toEqual([
      { date: '2026-12-29', after: '18:30', upTo: '23:59' },
      { date: '2026-12-30', after: '', upTo: '16:30' },
      { date: '2026-12-29', after: '16:30', upTo: '18:30' },
    ])
    // The next run sends nothing more.
    expect(await sendReminders({ store, sender, now: new Date(now.getTime() + 5 * 60_000) })).toEqual([])
    expect(sent).toHaveLength(1)
  })

  it('AC-1: two hours before, the second reminder — once', async () => {
    const { store } = world()
    const { sent, sender } = recorder()
    await sendReminders({ store, sender, now: at(24) })
    expect(await sendReminders({ store, sender, now: at(2) })).toEqual([
      { bookingId: 'b1', kind: '2h', sent: 1, failed: 0, gone: 0 },
    ])
    expect(sent[1].m).toEqual({
      title: 'Reminder: your appointment is today',
      body: 'Fruit facial · Wed 30 Dec · 4:30 PM · Parlour, Your area',
      link: MAP,
    })
    expect(await sendReminders({ store, sender, now: at(1.5) })).toEqual([])
    expect(sent).toHaveLength(2)
  })

  it('AC-1: each reminder is due from its time until the next one — never early, never after the start', () => {
    const due = (h: number) => dueReminders([BOOKING], at(h)).map((d) => d.kind)
    expect(due(25)).toEqual([])
    expect(due(24)).toEqual(['24h'])
    expect(due(10)).toEqual(['24h']) // a late run still sends it
    expect(due(2.01)).toEqual(['24h'])
    expect(due(2)).toEqual(['2h'])
    expect(due(0.1)).toEqual(['2h'])
    expect(due(0)).toEqual([])
    expect(due(-1)).toEqual([])
  })

  it('AC-1: a reminder whose time had passed when she booked is skipped (no "tomorrow" reminder hours before)', () => {
    const late = { ...BOOKING, since: at(6) }
    expect(dueReminders([late], at(5)).map((d) => d.kind)).toEqual([])
    expect(dueReminders([late], at(2)).map((d) => d.kind)).toEqual(['2h'])
    const veryLate = { ...BOOKING, since: at(1) }
    expect(dueReminders([veryLate], at(0.5))).toEqual([])
  })

  it('V-1: a rescheduled booking never sends the old reminder; it reminds at the new time', async () => {
    const bookings = [BOOKING]
    const { store } = world(bookings)
    const after = { store } // the same Firestore: what was already sent stays recorded
    const { sent, sender } = recorder()
    // The 24-hour reminder went out for 30 Dec 16:30; then the time moved to 31 Dec 11:00.
    await sendReminders({ store, sender, now: at(24) })
    bookings[0] = { ...BOOKING, date: '2026-12-31', start: '11:00', since: at(20) }
    // At the old 2-hour mark nothing is about the old time: the only reminder due is the new time's 24-hour one.
    expect(await sendReminders({ store: after.store, sender, now: at(2) })).toEqual([
      { bookingId: 'b1', kind: '24h', sent: 1, failed: 0, gone: 0 },
    ])
    // And the new time's 2-hour reminder at its own time.
    const newStart = new Date('2026-12-31T11:00:00+05:30')
    expect(
      await sendReminders({ store: after.store, sender, now: new Date(newStart.getTime() - 2 * HOUR) }),
    ).toEqual([{ bookingId: 'b1', kind: '2h', sent: 1, failed: 0, gone: 0 }])
    expect(sent.map((s) => s.m.body)).toEqual([
      'Fruit facial · Wed 30 Dec · 4:30 PM · Parlour, Your area',
      'Fruit facial · Thu 31 Dec · 11:00 AM · Parlour, Your area',
      'Fruit facial · Thu 31 Dec · 11:00 AM · Parlour, Your area',
    ])
  })

  it('AC-1: a failed send is retried once; a gone phone is not; errors are reported and retried next run', async () => {
    const { store } = world()
    const retry = recorder(['failed', 'failed'])
    expect(await sendReminders({ store, sender: retry.sender, now: at(24) })).toEqual([
      { bookingId: 'b1', kind: '24h', sent: 0, failed: 1, gone: 0 },
    ])
    expect(retry.sent).toHaveLength(2)
    // Nothing reached her phone, so it stays due: the next run tries again, and then it's done.
    expect(await sendReminders({ store, sender: retry.sender, now: at(23.9) })).toEqual([
      { bookingId: 'b1', kind: '24h', sent: 1, failed: 0, gone: 0 },
    ])
    expect(await sendReminders({ store, sender: retry.sender, now: at(23.8) })).toEqual([])
    const goneWorld = world()
    const gone = recorder(['gone'])
    expect(await sendReminders({ store: goneWorld.store, sender: gone.sender, now: at(24) })).toEqual([
      { bookingId: 'b1', kind: '24h', sent: 0, failed: 0, gone: 1 },
    ])
    expect(gone.sent).toHaveLength(1)
    // A phone that no longer exists is not tried again.
    expect(await sendReminders({ store: goneWorld.store, sender: gone.sender, now: at(23.9) })).toEqual([])
    // An error (reading her phones) is reported and the reminder stays due: the next run sends it.
    const w = world()
    const r = await sendReminders({
      store: { ...w.store, tokens: () => Promise.reject(new Error('quota')) },
      sender: recorder().sender,
      now: at(24),
    })
    expect(r).toEqual([{ bookingId: 'b1', kind: '24h', sent: 0, failed: 0, gone: 0, error: 'quota' }])
    const next = recorder()
    expect(await sendReminders({ store: w.store, sender: next.sender, now: at(23.9) })).toEqual([
      { bookingId: 'b1', kind: '24h', sent: 1, failed: 0, gone: 0 },
    ])
  })
})

describe('NTF-005 within the free plan', () => {
  it('AC-1: at most 8 reminders go out per run; the rest go out on the next run, none twice', async () => {
    const many = Array.from({ length: 11 }, (_, i) => ({ ...BOOKING, id: `b${String(i)}` }))
    const { store } = world(many)
    const { sent, sender } = recorder()
    expect(await sendReminders({ store, sender, now: at(24) })).toHaveLength(8)
    expect(await sendReminders({ store, sender, now: at(23.9) })).toHaveLength(3)
    expect(await sendReminders({ store, sender, now: at(23.8) })).toEqual([])
    expect(sent).toHaveLength(11)
  })
})

describe('NTF-005 in the Worker cron', () => {
  it('AC-1: the cron runs the reminders after expiry; failures and errors are logged — no phone token', async () => {
    const { runReminders } = await import('../src/index')
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      const failing = recorder(['failed', 'failed'])
      const r = await runReminders(
        { FIREBASE_PROJECT_ID: 'demo-parlour' },
        fetch,
        { store: world().store, sender: failing.sender },
        at(24),
      )
      expect(r).toEqual([{ bookingId: 'b1', kind: '24h', sent: 0, failed: 1, gone: 0 }])
      expect(errors).toHaveBeenCalledWith(
        'reminder 24h b1: 0 sent, 1 failed after retry, 0 phone(s) no longer registered',
      )
      const w = world()
      await runReminders(
        { FIREBASE_PROJECT_ID: 'demo-parlour' },
        fetch,
        { store: { ...w.store, tokens: () => Promise.reject(new Error('quota')) }, sender: failing.sender },
        at(24),
      )
      expect(errors).toHaveBeenCalledWith('reminder 24h b1: error quota')
      expect(JSON.stringify(errors.mock.calls)).not.toContain('her-phone')
    } finally {
      errors.mockRestore()
    }
  })

  it('AC-1: without the service account (or emulator) the reminders say they are not configured, never guess', async () => {
    const { runReminders } = await import('../src/index')
    expect(await runReminders({ FIREBASE_PROJECT_ID: 'demo-parlour' })).toBe('not configured')
  })

  it('reads by day ranges in parlour time, across midnight and the new year; nothing for an empty window', () => {
    const at = (iso: string) => Date.parse(iso)
    expect(startRanges(at('2026-12-31T23:10:00+05:30'), at('2027-01-01T01:15:30+05:30'))).toEqual([
      { date: '2026-12-31', after: '23:10', upTo: '23:59' },
      { date: '2027-01-01', after: '', upTo: '01:15' },
    ])
    expect(startRanges(at('2027-01-01T10:00:00+05:30'), at('2027-01-01T10:00:00+05:30'))).toEqual([])
  })

  it('C-091: a reminder that reaches no phone is retried on each run for an hour after its time, then given up', async () => {
    const { store, cursor } = world()
    const tries: Date[] = []
    const sender: PushSender = {
      send: () => {
        tries.push(new Date())
        return Promise.resolve('failed')
      },
    }
    // Runs every 15 minutes from the 2-hour reminder's time (14:30) on.
    const runs = [0, 15, 30, 45, 60, 75].map((m) => new Date(at(2).getTime() + m * 60_000))
    const attempted: number[] = []
    for (const now of runs) {
      const before = tries.length
      await sendReminders({ store, sender, now })
      attempted.push(tries.length - before)
    }
    // Two tries per run (one retry) up to an hour after its time (the run at +60 was held for by the one before);
    // then it is given up and the cursor moves on.
    expect(attempted).toEqual([2, 2, 2, 2, 2, 0])
    expect(cursor()).toEqual(runs[5])
  })
})
