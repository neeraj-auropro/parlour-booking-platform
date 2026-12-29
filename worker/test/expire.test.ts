// BKG-011: the expiry job, against a fake Firestore REST API (the emulator test lives in web-ui/tests/rules).
import { exportPKCS8, generateKeyPair, jwtVerify } from 'jose'
import { describe, expect, it } from 'vitest'
import { expireRequests, firestoreRest } from '../../web-ui/src/shared/expireRequests'
import { serviceAccountToken } from '../src/serviceAccount'
import { runExpiry } from '../src/index'

const BASE = 'https://firestore.test/v1/projects/p/databases/(default)/documents'
const HOUR = 3_600_000

interface Call {
  url: string
  body: unknown
}

/** A fake Firestore REST API: answers runQuery with `docs` and records every commit. */
function fakeFirestore(docs: unknown[]) {
  const calls: Call[] = []
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const body: unknown = JSON.parse(String(init?.body ?? '{}'))
    calls.push({ url, body })
    if (url.endsWith(':runQuery')) return new Response(JSON.stringify(docs.map((document) => ({ document }))))
    return new Response('{}')
  }) as typeof fetch
  return { calls, fs: firestoreRest({ base: BASE, token: () => Promise.resolve('t'), fetch: fetcher }) }
}

const request = (id: string, createdAt: Date, expiryHours = 4, date = '2026-12-16') => ({
  name: `projects/p/databases/(default)/documents/bookings/${id}`,
  updateTime: '2026-12-12T00:00:00.000001Z',
  fields: {
    status: { stringValue: 'requested' },
    date: { stringValue: date },
    expiryHours: { integerValue: String(expiryHours) },
    createdAt: { timestampValue: createdAt.toISOString() },
  },
})

describe('expire unanswered requests', () => {
  it('AC-1: a request older than the expiry setting becomes Expired, the slot reopens, and the customer is invited to book again', async () => {
    const now = new Date('2026-12-12T10:00:00Z')
    const { calls, fs } = fakeFirestore([
      request('old', new Date(now.getTime() - 5 * HOUR)),
      request('fresh', new Date(now.getTime() - 1 * HOUR)),
    ])
    expect((await expireRequests(fs, now)).expired).toEqual(['old'])
    // It asked only for requests still waiting.
    expect(JSON.stringify(calls[0].body)).toContain('"requested"')
    const commits = calls.filter((c) => c.url.endsWith(':commit'))
    expect(commits).toHaveLength(1)
    expect(commits[0].body).toEqual({
      writes: [
        {
          update: {
            name: 'projects/p/databases/(default)/documents/bookings/old',
            fields: { status: { stringValue: 'expired' } },
          },
          updateMask: { fieldPaths: ['status'] },
          updateTransforms: [{ fieldPath: 'expiredAt', setToServerValue: 'REQUEST_TIME' }],
          // Only if nobody answered it meanwhile.
          currentDocument: { updateTime: '2026-12-12T00:00:00.000001Z' },
        },
        {
          update: { name: 'projects/p/databases/(default)/documents/slots/2026-12-16', fields: {} },
          updateMask: { fieldPaths: ['holds.`old`'] },
        },
      ],
    })
  })

  it("V-1: expiry is judged on server time, never the customer's phone clock", async () => {
    // Exactly at createdAt + 4 h it expires; a second earlier it does not. "now" is the Worker's own clock.
    const createdAt = new Date('2026-12-12T06:00:00Z')
    const at = new Date(createdAt.getTime() + 4 * HOUR)
    expect((await expireRequests(fakeFirestore([request('r', createdAt)]).fs, at)).expired).toEqual(['r'])
    expect(
      (await expireRequests(fakeFirestore([request('r', createdAt)]).fs, new Date(at.getTime() - 1000)))
        .expired,
    ).toEqual([])
    // The expiry setting stored with the request is used (C-037): 1 hour here.
    expect(
      (
        await expireRequests(
          fakeFirestore([request('r', createdAt, 1)]).fs,
          new Date(createdAt.getTime() + HOUR),
        )
      ).expired,
    ).toEqual(['r'])
  })

  it('a request answered meanwhile is left alone, and the others still expire', async () => {
    const now = new Date('2026-12-12T10:00:00Z')
    const calls: string[] = []
    const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith(':runQuery'))
        return new Response(
          JSON.stringify(
            [
              request('a', new Date(now.getTime() - 5 * HOUR)),
              request('b', new Date(now.getTime() - 5 * HOUR)),
            ].map((document) => ({ document })),
          ),
        )
      const body = String(init?.body)
      calls.push(body)
      // The owner confirmed "a" a moment ago: its precondition fails.
      return body.includes('/bookings/a')
        ? new Response('{"error":{"status":"FAILED_PRECONDITION"}}', { status: 400 })
        : new Response('{}')
    }) as typeof fetch
    const fs = firestoreRest({ base: BASE, token: () => Promise.resolve('t'), fetch: fetcher })
    expect(await expireRequests(fs, now)).toEqual({ expired: ['b'], movesExpired: [], failed: [] })
    expect(calls).toHaveLength(2)
  })

  it('signs in as the service account with a short-lived token for Firestore and (NTF-004) Cloud Messaging only', async () => {
    const { privateKey, publicKey } = await generateKeyPair('RS256', { extractable: true })
    const sa = {
      client_email: 'expiry@p.iam.gserviceaccount.com',
      private_key: await exportPKCS8(privateKey),
    }
    let assertion = ''
    const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
      expect(String(input)).toBe('https://oauth2.googleapis.com/token')
      const form = new URLSearchParams(String(init?.body))
      expect(form.get('grant_type')).toBe('urn:ietf:params:oauth:grant-type:jwt-bearer')
      assertion = form.get('assertion') ?? ''
      return new Response(JSON.stringify({ access_token: 'access-1', expires_in: 3600 }))
    }) as typeof fetch
    expect(await serviceAccountToken(JSON.stringify(sa), fetcher)).toBe('access-1')
    const { payload } = await jwtVerify(assertion, publicKey, {
      audience: 'https://oauth2.googleapis.com/token',
    })
    expect(payload.iss).toBe(sa.client_email)
    expect(payload.scope).toBe(
      'https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/firebase.messaging',
    )
  })

  it('the cron job does nothing until it is configured, and uses the emulator in development', async () => {
    const seen: string[] = []
    const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
      seen.push(`${String(input)} ${new Headers(init?.headers).get('authorization') ?? ''}`)
      return new Response('[]')
    }) as typeof fetch
    expect(await runExpiry({ FIREBASE_PROJECT_ID: 'demo-parlour' }, fetcher)).toBe('not configured')
    expect(seen).toEqual([])
    expect(
      await runExpiry(
        { FIREBASE_PROJECT_ID: 'demo-parlour', FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080' },
        fetcher,
      ),
    ).toEqual({ expired: [], movesExpired: [], failed: [] })
    // Waiting requests, then reschedule requests (audit 2026-12-29, finding 9).
    expect(seen).toEqual([
      'http://127.0.0.1:8080/v1/projects/demo-parlour/databases/(default)/documents:runQuery Bearer owner',
      'http://127.0.0.1:8080/v1/projects/demo-parlour/databases/(default)/documents:runQuery Bearer owner',
    ])
  })

  it('any other failure (permissions, quota) is reported, and the other requests still expire', async () => {
    const now = new Date('2026-12-12T10:00:00Z')
    const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith(':runQuery'))
        return new Response(
          JSON.stringify(
            [
              request('a', new Date(now.getTime() - 5 * HOUR)),
              request('b', new Date(now.getTime() - 5 * HOUR)),
            ].map((document) => ({ document })),
          ),
        )
      return String(init?.body).includes('/bookings/a')
        ? new Response('{"error":{"status":"PERMISSION_DENIED"}}', { status: 403 })
        : new Response('{}')
    }) as typeof fetch
    const fs = firestoreRest({ base: BASE, token: () => Promise.resolve('t'), fetch: fetcher })
    expect(await expireRequests(fs, now)).toEqual({
      expired: ['b'],
      movesExpired: [],
      failed: [{ id: 'a', error: 'commit failed: 403' }],
    })
  })

  it('a broken service-account secret fails without echoing it', async () => {
    await expect(serviceAccountToken('{ not json SECRET-PART', fetch)).rejects.toThrow(
      /^service account JSON invalid$/,
    )
  })

  it('V-1: if the customer neither accepts nor declines before expiry, the suggested slot is released', async () => {
    const now = new Date('2026-12-12T10:00:00Z')
    const suggested = (id: string, suggestedAt: Date) => ({
      ...request(id, new Date(now.getTime() - 9 * HOUR)),
      fields: {
        ...request(id, new Date(now.getTime() - 9 * HOUR)).fields,
        status: { stringValue: 'suggested' },
        suggestedDate: { stringValue: '2026-12-17' },
        suggestedStart: { stringValue: '17:30' },
        suggestedAt: { timestampValue: suggestedAt.toISOString() },
      },
    })
    // Asked 9 hours ago, but the suggestion was made 1 hour ago: she still has 3 hours. The other's is 5 hours old.
    const { calls, fs } = fakeFirestore([
      suggested('recent', new Date(now.getTime() - HOUR)),
      suggested('stale', new Date(now.getTime() - 5 * HOUR)),
    ])
    expect((await expireRequests(fs, now)).expired).toEqual(['stale'])
    // Suggestions are looked for too, and the suggested day's hold is the one freed.
    expect(JSON.stringify(calls[0].body)).toContain('"suggested"')
    const commit = calls.find((c) => c.url.endsWith(':commit'))
    expect(JSON.stringify(commit?.body)).toContain('slots/2026-12-17')
  })

  it('a suggestion whose time has started expires even if her time to answer has not run out', async () => {
    // Suggested 1 hour ago (3 hours left to answer) for 17:30 on 12 Dec; it is now 17:31 in India.
    const now = new Date('2026-12-12T12:01:00Z')
    const doc = request('soon', new Date(now.getTime() - 9 * HOUR))
    doc.fields = {
      ...doc.fields,
      status: { stringValue: 'suggested' },
      suggestedDate: { stringValue: '2026-12-12' },
      suggestedStart: { stringValue: '17:30' },
      suggestedAt: { timestampValue: new Date(now.getTime() - HOUR).toISOString() },
    } as typeof doc.fields
    expect((await expireRequests(fakeFirestore([doc]).fs, now)).expired).toEqual(['soon'])
  })
})
