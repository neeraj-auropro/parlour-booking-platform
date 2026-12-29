// NTF-004 through the Worker itself: POST /api/push (signed-in callers only, V-1), CORS for the app's origin only,
// the FCM request it sends, and pushes for requests the cron job expires.
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWK } from 'jose'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { fcmSender } from '../src/fcm'
import { createWorker, runExpiry, type Env, type PushDeps } from '../src/index'
import type { PushMessage, StoredBooking } from '../../web-ui/src/shared/pushEvents'

const PROJECT = 'demo-parlour'
const APP = 'https://parlour.web.app'
const ENV: Env = { FIREBASE_PROJECT_ID: PROJECT, ALLOWED_ORIGIN: APP }
const NOW = new Date('2026-12-26T10:00:00Z')
let key: Awaited<ReturnType<typeof generateKeyPair>>
let keys: ReturnType<typeof createLocalJWKSet>

beforeAll(async () => {
  key = await generateKeyPair('RS256')
  const jwk: JWK = { ...(await exportJWK(key.publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' }
  keys = createLocalJWKSet({ keys: [jwk] })
})

const idToken = (uid: string) => {
  const now = Math.floor(Date.now() / 1000)
  return new SignJWT({ auth_time: now - 60 })
    .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
    .setIssuer(`https://securetoken.google.com/${PROJECT}`)
    .setAudience(PROJECT)
    .setSubject(uid)
    .setIssuedAt(now - 60)
    .setExpirationTime('1h')
    .sign(key.privateKey)
}

const BOOKING: StoredBooking = {
  customerId: 'cust-1',
  date: '2026-12-30',
  start: '16:30',
  items: [{ name: 'Fruit facial' }],
  suggestedDate: '',
  suggestedStart: '',
}
function fakePush(sent: { token: string; m: PushMessage }[]): PushDeps {
  return {
    store: {
      booking: (id) => Promise.resolve(id === 'b1' ? BOOKING : null),
      isOwner: (uid) => Promise.resolve(uid === 'owner-uid'),
      notice: () => Promise.resolve({ at: new Date(NOW.getTime() - 1000) }),
      tokens: (bell) => Promise.resolve(bell === 'cust-1' ? ['her-phone'] : ['owner-phone']),
      claimOnce: () => Promise.resolve(true),
    },
    sender: {
      send: (token, m) => {
        sent.push({ token, m })
        return Promise.resolve('sent')
      },
    },
  }
}

async function post(
  body: unknown,
  auth?: string,
  worker = createWorker({ keys, push: () => fakePush([]), now: () => NOW }),
) {
  const res = await worker.fetch(
    new Request('https://worker.test/api/push', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: APP, ...(auth ? { authorization: auth } : {}) },
      body: JSON.stringify(body),
    }),
    ENV,
  )
  return { status: res.status, cors: res.headers.get('access-control-allow-origin') }
}

describe('NTF-004 Worker route', () => {
  it('AC-1: the owner confirming asks the Worker; her phone gets the push', async () => {
    const sent: { token: string; m: PushMessage }[] = []
    const worker = createWorker({ keys, push: () => fakePush(sent), now: () => NOW })
    expect(
      await post({ bookingId: 'b1', kind: 'confirmed' }, `Bearer ${await idToken('owner-uid')}`, worker),
    ).toEqual({
      status: 200,
      cors: APP,
    })
    expect(sent).toEqual([
      {
        token: 'her-phone',
        m: {
          title: 'Your booking is confirmed',
          body: 'Fruit facial · Wed 30 Dec · 4:30 PM',
          link: '/booking/b1',
        },
      },
    ])
  })

  it('V-1: no token → 401; someone not involved → 403; nothing is sent either way', async () => {
    const sent: { token: string; m: PushMessage }[] = []
    const worker = createWorker({ keys, push: () => fakePush(sent), now: () => NOW })
    expect((await post({ bookingId: 'b1', kind: 'confirmed' }, undefined, worker)).status).toBe(401)
    expect((await post({ bookingId: 'b1', kind: 'confirmed' }, 'Bearer forged', worker)).status).toBe(401)
    expect(
      (await post({ bookingId: 'b1', kind: 'confirmed' }, `Bearer ${await idToken('stranger')}`, worker))
        .status,
    ).toBe(403)
    expect(
      (await post({ bookingId: 'b1', kind: 'expired' }, `Bearer ${await idToken('owner-uid')}`, worker))
        .status,
    ).toBe(403)
    expect((await post({ bookingId: 'b1' }, `Bearer ${await idToken('owner-uid')}`, worker)).status).toBe(400)
    expect(sent).toEqual([])
  })

  it('V-1: only the app’s own address may call it from a browser (CORS); others get no permission', async () => {
    const worker = createWorker({ keys, push: () => fakePush([]), now: () => NOW })
    const preflight = (origin: string) =>
      worker.fetch(
        new Request('https://worker.test/api/push', {
          method: 'OPTIONS',
          headers: { origin, 'access-control-request-method': 'POST' },
        }),
        ENV,
      )
    const ok = await preflight(APP)
    expect(ok.status).toBe(204)
    expect(ok.headers.get('access-control-allow-origin')).toBe(APP)
    expect(ok.headers.get('access-control-allow-headers')).toContain('authorization')
    expect((await preflight('https://evil.example')).status).toBe(403)
  })

  it('AC-1: without the service account (or emulator) the Worker says it is not configured, never guesses', async () => {
    const worker = createWorker({ keys, now: () => NOW })
    expect(
      (await post({ bookingId: 'b1', kind: 'confirmed' }, `Bearer ${await idToken('owner-uid')}`, worker))
        .status,
    ).toBe(503)
  })

  it('AC-1: the FCM request carries the text and opens the booking in the app; gone phones are told apart', async () => {
    const calls: { url: string; init: RequestInit }[] = []
    const answers = [200, 404, 500]
    const fake = (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), init: init ?? {} })
      return Promise.resolve(new Response('{}', { status: answers.shift() ?? 200 }))
    }
    const sender = fcmSender({
      projectId: PROJECT,
      appUrl: `${APP}/`,
      token: () => Promise.resolve('tok'),
      fetch: fake as typeof fetch,
    })
    const m = {
      title: 'Your booking is confirmed',
      body: 'Fruit facial · Wed 30 Dec · 4:30 PM',
      link: '/booking/b1',
    }
    expect(await sender.send('her-phone', m)).toBe('sent')
    expect(await sender.send('old-phone', m)).toBe('gone')
    expect(await sender.send('her-phone', m)).toBe('failed')
    expect(calls[0].url).toBe(`https://fcm.googleapis.com/v1/projects/${PROJECT}/messages:send`)
    expect((calls[0].init.headers as Record<string, string>).authorization).toBe('Bearer tok')
    expect(JSON.parse(String(calls[0].init.body))).toEqual({
      message: {
        token: 'her-phone',
        notification: { title: m.title, body: m.body },
        data: { link: '/booking/b1' },
        webpush: { fcm_options: { link: `${APP}/booking/b1` } },
      },
    })
  })

  it('AC-1: each request the cron job expires pushes its customer', async () => {
    const sent: { token: string; m: PushMessage }[] = []
    const expired = new Date(Date.now() - 5 * 3_600_000).toISOString()
    // The Firestore emulator's REST API, faked: one waiting request that has expired; every commit applies.
    const fake = (url: string | URL | Request) => {
      const u = String(url)
      if (u.endsWith(':runQuery'))
        return Promise.resolve(
          Response.json([
            {
              document: {
                name: `projects/${PROJECT}/databases/(default)/documents/bookings/b1`,
                updateTime: 't',
                fields: {
                  status: { stringValue: 'requested' },
                  customerId: { stringValue: 'cust-1' },
                  date: { stringValue: '2026-12-30' },
                  start: { stringValue: '16:30' },
                  expiryHours: { integerValue: '4' },
                  createdAt: { timestampValue: expired },
                },
              },
            },
          ]),
        )
      return Promise.resolve(new Response('{}'))
    }
    const push = fakePush(sent)
    const result = await runExpiry(
      { FIREBASE_PROJECT_ID: PROJECT, FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080' },
      fake as typeof fetch,
      { ...push, store: { ...push.store, notice: () => Promise.resolve({ at: new Date() }) } },
    )
    expect(result).toEqual({ expired: ['b1'], movesExpired: [], failed: [] })
    expect(sent).toEqual([
      {
        token: 'her-phone',
        m: {
          title: 'Your request expired',
          body: 'Fruit facial · Wed 30 Dec · 4:30 PM',
          link: '/booking/b1',
        },
      },
    ])
  })
})

describe('NTF-004 failures are logged, never silent', () => {
  it('AC-2: a push that still fails after its retry is logged with the event and counts — no phone token, no secret', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      const deps = fakePush([])
      const failing: PushDeps = { ...deps, sender: { send: () => Promise.resolve('failed') } }
      const worker = createWorker({ keys, push: () => failing, now: () => NOW })
      expect(
        (await post({ bookingId: 'b1', kind: 'confirmed' }, `Bearer ${await idToken('owner-uid')}`, worker))
          .status,
      ).toBe(200)
      expect(errors).toHaveBeenCalledWith('push confirmed b1: 0 sent, 1 failed after retry')
      expect(JSON.stringify(errors.mock.calls)).not.toContain('her-phone')
    } finally {
      errors.mockRestore()
    }
  })

  it('AC-2: the cron job logs expiry pushes that fail, and any error, instead of swallowing them', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      const expired = new Date(Date.now() - 5 * 3_600_000).toISOString()
      const fake = (url: string | URL | Request) =>
        Promise.resolve(
          String(url).endsWith(':runQuery')
            ? Response.json([
                {
                  document: {
                    name: `projects/${PROJECT}/databases/(default)/documents/bookings/b1`,
                    updateTime: 't',
                    fields: {
                      status: { stringValue: 'requested' },
                      customerId: { stringValue: 'cust-1' },
                      date: { stringValue: '2026-12-30' },
                      start: { stringValue: '16:30' },
                      expiryHours: { integerValue: '4' },
                      createdAt: { timestampValue: expired },
                    },
                  },
                },
              ])
            : new Response('{}'),
        )
      const deps = fakePush([])
      const env = { FIREBASE_PROJECT_ID: PROJECT, FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080' }
      const store = { ...deps.store, notice: () => Promise.resolve({ at: new Date() }) }
      await runExpiry(env, fake as typeof fetch, { store, sender: { send: () => Promise.resolve('failed') } })
      expect(errors).toHaveBeenCalledWith('push expired b1: 0 sent, 1 failed after retry')
      errors.mockClear()
      await runExpiry(env, fake as typeof fetch, {
        store: { ...store, tokens: () => Promise.reject(new Error('quota')) },
        sender: deps.sender,
      })
      expect(errors).toHaveBeenCalledWith('push expired b1: error quota')
    } finally {
      errors.mockRestore()
    }
  })
})

describe('audit 29 Dec, finding 14', () => {
  it('V-1: the route hands the token’s sign-in time to the owner check (sign out everywhere ends old sessions)', async () => {
    const asked: { uid: string; authTime: unknown }[] = []
    const deps = fakePush([])
    const worker = createWorker({
      keys,
      push: () => ({
        ...deps,
        store: {
          ...deps.store,
          isOwner: (uid: string, authTime?: Date) => {
            asked.push({ uid, authTime })
            return Promise.resolve(uid === 'owner-uid')
          },
        },
      }),
      now: () => NOW,
    })
    const token = await idToken('owner-uid')
    const { auth_time } = JSON.parse(atob(token.split('.')[1] ?? '')) as { auth_time: number }
    expect((await post({ bookingId: 'b1', kind: 'confirmed' }, `Bearer ${token}`, worker)).status).toBe(200)
    expect(asked).toEqual([{ uid: 'owner-uid', authTime: new Date(auth_time * 1000) }])
  })
})
