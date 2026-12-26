// NTF-004: pushes for booking events — who is told, what it says, the guard (V-1), one retry (AC-2), no key in the
// web app (V-2). The core (web-ui/src/shared/pushEvents.ts) is run with an in-memory store and a fake sender.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  pushEvent,
  type PushMessage,
  type PushSender,
  type PushStore,
  type StoredBooking,
} from '../../web-ui/src/shared/pushEvents'

const NOW = new Date('2026-12-26T10:00:00Z')
const BOOKING: StoredBooking = {
  customerId: 'cust-1',
  date: '2026-12-30',
  start: '16:30',
  items: [{ name: 'Fruit facial' }, { name: 'Eyebrow threading' }],
  suggestedDate: '',
  suggestedStart: '',
}

function world(
  over: { booking?: StoredBooking | null; noticeAge?: number | null; tokens?: Record<string, string[]> } = {},
) {
  const booking = over.booking === undefined ? BOOKING : over.booking
  const claimed = new Set<string>()
  const store: PushStore = {
    booking: (id) => Promise.resolve(id === 'b1' ? booking : null),
    isOwner: (uid) => Promise.resolve(uid === 'owner-uid'),
    notice: (_bell, id) =>
      Promise.resolve(
        over.noticeAge === null || !id.startsWith('b1_')
          ? null
          : { at: new Date(NOW.getTime() - (over.noticeAge ?? 5_000)) },
      ),
    claimOnce: (key) => Promise.resolve(claimed.has(key) ? false : (claimed.add(key), true)),
    tokens: (bell) =>
      Promise.resolve((over.tokens ?? { owner: ['owner-phone'], 'cust-1': ['her-phone'] })[bell] ?? []),
  }
  const sent: { token: string; message: PushMessage }[] = []
  return { store, sent }
}

function sender(
  sent: { token: string; message: PushMessage }[],
  answers: ('sent' | 'gone' | 'failed')[] = [],
) {
  const s: PushSender = {
    send(token, message) {
      sent.push({ token, message })
      return Promise.resolve(answers.shift() ?? 'sent')
    },
  }
  return s
}

describe('NTF-004 pushes for booking events', () => {
  it('AC-1: each change pushes the affected person, with the service, date and time, opening the booking', async () => {
    const cases = [
      {
        kind: 'requested',
        by: 'cust-1',
        to: 'owner-phone',
        title: 'New booking request',
        link: '/owner/booking/b1',
      },
      {
        kind: 'confirmed',
        by: 'owner-uid',
        to: 'her-phone',
        title: 'Your booking is confirmed',
        link: '/booking/b1',
      },
      {
        kind: 'declined',
        by: 'owner-uid',
        to: 'her-phone',
        title: "Your request couldn't be accepted",
        link: '/booking/b1',
      },
      {
        kind: 'cancelled',
        by: 'cust-1',
        to: 'owner-phone',
        title: 'Booking cancelled',
        link: '/owner/booking/b1',
      },
      { kind: 'expired', by: 'system', to: 'her-phone', title: 'Your request expired', link: '/booking/b1' },
    ] as const
    for (const c of cases) {
      const { store, sent } = world()
      const result = await pushEvent(
        { store, sender: sender(sent), now: NOW },
        c.by === 'system' ? 'system' : { uid: c.by },
        'b1',
        c.kind,
      )
      expect(result, c.kind).toEqual({ status: 'done', sent: 1, failed: 0 })
      expect(sent, c.kind).toEqual([
        {
          token: c.to,
          message: {
            title: c.title,
            body: 'Fruit facial, Eyebrow threading · Wed 30 Dec · 4:30 PM',
            link: c.link,
          },
        },
      ])
    }
  })

  it('AC-1: a suggestion tells her the suggested day and time', async () => {
    const { store, sent } = world({
      booking: { ...BOOKING, suggestedDate: '2026-12-31', suggestedStart: '11:00' },
    })
    await pushEvent({ store, sender: sender(sent), now: NOW }, { uid: 'owner-uid' }, 'b1', 'suggested')
    expect(sent).toEqual([
      {
        token: 'her-phone',
        message: {
          title: 'The parlour suggests another time',
          body: 'Fruit facial, Eyebrow threading · Thu 31 Dec · 11:00 AM',
          link: '/booking/b1',
        },
      },
    ])
  })

  it('AC-1: every phone she turned notifications on for gets it; none registered → nothing sent, not an error', async () => {
    const { store, sent } = world({ tokens: { 'cust-1': ['phone-a', 'phone-b'] } })
    expect(
      await pushEvent({ store, sender: sender(sent), now: NOW }, { uid: 'owner-uid' }, 'b1', 'confirmed'),
    ).toEqual({
      status: 'done',
      sent: 2,
      failed: 0,
    })
    expect(sent.map((s) => s.token)).toEqual(['phone-a', 'phone-b'])
    const none = world({ tokens: {} })
    expect(
      await pushEvent(
        { store: none.store, sender: sender(none.sent), now: NOW },
        { uid: 'owner-uid' },
        'b1',
        'confirmed',
      ),
    ).toEqual({
      status: 'done',
      sent: 0,
      failed: 0,
    })
  })

  it('V-1: asking again for the same change sends nothing (each event pushes once)', async () => {
    const { store, sent } = world()
    const deps = { store, sender: sender(sent), now: NOW }
    expect((await pushEvent(deps, { uid: 'cust-1' }, 'b1', 'requested')).status).toBe('done')
    expect(await pushEvent(deps, { uid: 'cust-1' }, 'b1', 'requested')).toEqual({
      status: 'refused',
      reason: 'duplicate',
    })
    expect(await pushEvent(deps, { uid: 'cust-1' }, 'b1', 'requested')).toEqual({
      status: 'refused',
      reason: 'duplicate',
    })
    expect(sent).toHaveLength(1)
  })

  it('AC-2: a failed delivery is retried once, then given up; a phone FCM says is gone is not retried', async () => {
    const once = world()
    expect(
      await pushEvent(
        { store: once.store, sender: sender(once.sent, ['failed', 'sent']), now: NOW },
        { uid: 'owner-uid' },
        'b1',
        'confirmed',
      ),
    ).toEqual({ status: 'done', sent: 1, failed: 0 })
    expect(once.sent).toHaveLength(2)
    const twice = world()
    expect(
      await pushEvent(
        { store: twice.store, sender: sender(twice.sent, ['failed', 'failed']), now: NOW },
        { uid: 'owner-uid' },
        'b1',
        'confirmed',
      ),
    ).toEqual({ status: 'done', sent: 0, failed: 1 })
    expect(twice.sent).toHaveLength(2) // the first try and exactly one retry
    const gone = world()
    expect(
      await pushEvent(
        { store: gone.store, sender: sender(gone.sent, ['gone']), now: NOW },
        { uid: 'owner-uid' },
        'b1',
        'confirmed',
      ),
    ).toEqual({ status: 'done', sent: 0, failed: 1 })
    expect(gone.sent).toHaveLength(1)
  })

  it('AC-2: a sender that throws counts as a failure (retried once), never an unhandled error', async () => {
    const { store } = world()
    let calls = 0
    const throwing: PushSender = {
      send: () => {
        calls++
        return Promise.reject(new Error('network'))
      },
    }
    expect(
      await pushEvent({ store, sender: throwing, now: NOW }, { uid: 'owner-uid' }, 'b1', 'confirmed'),
    ).toEqual({
      status: 'done',
      sent: 0,
      failed: 1,
    })
    expect(calls).toBe(2)
  })

  it('V-1: only someone involved in that booking can trigger it, and only for a change that just happened', async () => {
    const refused = async (caller: { uid: string } | 'system', id: string, kind: string, over = {}) => {
      const { store, sent } = world(over)
      const r = await pushEvent({ store, sender: sender(sent), now: NOW }, caller, id, kind)
      expect(sent, `${kind} ${JSON.stringify(caller)}`).toEqual([])
      return r.status
    }
    // Another customer, about someone else's booking.
    expect(await refused({ uid: 'someone-else' }, 'b1', 'confirmed')).toBe('refused')
    // A booking that doesn't exist.
    expect(await refused({ uid: 'cust-1' }, 'nope', 'requested')).toBe('refused')
    // No bell item for that change (it didn't happen), or an old one (a replay).
    expect(await refused({ uid: 'owner-uid' }, 'b1', 'confirmed', { noticeAge: null })).toBe('refused')
    expect(await refused({ uid: 'owner-uid' }, 'b1', 'confirmed', { noticeAge: 11 * 60_000 })).toBe('refused')
    // Kinds that aren't pushes, or made up.
    expect(await refused({ uid: 'owner-uid' }, 'b1', 'done')).toBe('refused')
    expect(await refused({ uid: 'owner-uid' }, 'b1', '<script>')).toBe('refused')
    // Expiry is the Worker's own: no app caller can claim it.
    expect(await refused({ uid: 'cust-1' }, 'b1', 'expired')).toBe('refused')
    expect(await refused({ uid: 'owner-uid' }, 'b1', 'expired')).toBe('refused')
  })
})

describe('NTF-004 V-2', () => {
  const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'web-ui')
  function files(dir: string): string[] {
    if (!existsSync(dir)) return []
    return readdirSync(dir).flatMap((f) => {
      const p = path.join(dir, f)
      return statSync(p).isDirectory() ? files(p) : [p]
    })
  }
  it('V-2: no service account key (or its name) appears in the web app’s code or its built bundle', () => {
    const code = [...files(path.join(ROOT, 'src')), ...files(path.join(ROOT, 'dist'))].filter((f) =>
      /\.(ts|tsx|js|mjs|html)$/.test(f),
    )
    expect(code.length).toBeGreaterThan(10)
    const bad = code.filter((f) => {
      const text = readFileSync(f, 'utf8')
      return /BEGIN (RSA )?PRIVATE KEY|"private_key"|private_key_id|FIREBASE_SERVICE_ACCOUNT|serviceAccountToken/.test(
        text,
      )
    })
    // The shared expiry/push modules only *receive* a token from the Worker; they never hold a key.
    expect(bad.map((f) => path.relative(ROOT, f))).toEqual([])
  })
})
