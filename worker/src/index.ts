// Cloudflare Worker (FND-008): server-side jobs for the parlour app (push, cron) will live here.
// Every /api/* route requires a valid Firebase ID token; /health is public.
import type { JWTVerifyGetKey } from 'jose'
import { bearer, firebaseKeys, verifyFirebaseToken } from './auth'
import {
  expireRequests,
  firestoreRest,
  type ExpiryResult,
  type Firestore,
} from '../../web-ui/src/shared/expireRequests'
import { serviceAccountToken } from './serviceAccount'
import { fcmSender } from './fcm'
import {
  pushEvent,
  restPushStore,
  type Caller,
  type PushSender,
  type PushStore,
} from '../../web-ui/src/shared/pushEvents'
import {
  restReminderStore,
  sendReminders,
  type ReminderResult,
  type ReminderStore,
} from '../../web-ui/src/shared/reminders'
import {
  restSummaryStore,
  sendMorningSummary,
  type SummaryResult,
  type SummaryStore,
} from '../../web-ui/src/shared/morningSummary'

export interface Env {
  /** Public: the Firebase project whose ID tokens are accepted (wrangler.toml [vars]). */
  FIREBASE_PROJECT_ID: string
  /** Set at deploy time: wrangler deploy --var VERSION:<git sha>. */
  VERSION?: string
  /** Secret (wrangler secret put): the service account's JSON key, for Firestore writes (BKG-011, C-044). */
  FIREBASE_SERVICE_ACCOUNT?: string
  /** Development only (.dev.vars): talk to the Firestore emulator instead, as its admin. */
  FIRESTORE_EMULATOR_HOST?: string
  /** NTF-004 (public): the app's address, the only origin allowed to call /api/* from a browser (C-011, C-066). */
  ALLOWED_ORIGIN?: string
  /** NTF-004 (public): where a tapped push opens (the app's address). Defaults to ALLOWED_ORIGIN. */
  APP_URL?: string
}

/** What pushing needs: Firestore (as the service account) and FCM. */
export interface PushDeps {
  store: PushStore
  sender: PushSender
}

/**
 * NTF-004: runs one event's push and logs anything that went wrong (sends still failing after their retry, or an
 * error) with the event and counts only: never a phone token, never a secret. Returns the result, or 'error'.
 */
async function pushAndLog(
  deps: PushDeps,
  now: Date,
  caller: Caller,
  bookingId: string,
  kind: string,
): Promise<Awaited<ReturnType<typeof pushEvent>> | 'error'> {
  try {
    const r = await pushEvent({ ...deps, now }, caller, bookingId, kind)
    if (r.status === 'done' && r.failed > 0)
      console.error(
        `push ${kind} ${bookingId}: ${String(r.sent)} sent, ${String(r.failed)} failed after retry`,
      )
    return r
  } catch (e) {
    console.error(`push ${kind} ${bookingId}: error ${e instanceof Error ? e.message : 'unknown'}`)
    return 'error'
  }
}

/**
 * Firestore (as the service account) and the sender, or 'not configured' until the service account is set (C-044,
 * C-066). With the emulator (development) Firestore is the emulator's and "sending" is only logged: there is no FCM
 * emulator.
 */
function backend(env: Env, fetcher: typeof fetch): { fs: Firestore; sender: PushSender } | 'not configured' {
  const path = `/v1/projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents`
  if (env.FIRESTORE_EMULATOR_HOST)
    return {
      fs: firestoreRest({
        base: `http://${env.FIRESTORE_EMULATOR_HOST}${path}`,
        token: () => Promise.resolve('owner'),
        fetch: fetcher,
      }),
      sender: {
        send: (_phone, m) => {
          console.log(`push (development, not sent): ${m.title} | ${m.body}`)
          return Promise.resolve('sent' as const)
        },
      },
    }
  const sa = env.FIREBASE_SERVICE_ACCOUNT
  if (!sa) return 'not configured'
  let token: Promise<string> | undefined
  const getToken = () => (token ??= serviceAccountToken(sa, fetcher))
  return {
    fs: firestoreRest({ base: `https://firestore.googleapis.com${path}`, token: getToken, fetch: fetcher }),
    sender: fcmSender({
      projectId: env.FIREBASE_PROJECT_ID,
      appUrl: env.APP_URL ?? env.ALLOWED_ORIGIN ?? '',
      token: getToken,
      fetch: fetcher,
    }),
  }
}

/** NTF-004: the store and sender for booking-event pushes. */
export function pushDeps(env: Env, fetcher: typeof fetch = fetch): PushDeps | 'not configured' {
  const b = backend(env, fetcher)
  return b === 'not configured' ? b : { store: restPushStore(b.fs), sender: b.sender }
}

/** NTF-005: what the reminders need. */
export interface ReminderDeps {
  store: ReminderStore
  sender: PushSender
}

export function reminderDeps(env: Env, fetcher: typeof fetch = fetch): ReminderDeps | 'not configured' {
  const b = backend(env, fetcher)
  return b === 'not configured' ? b : { store: restReminderStore(b.fs), sender: b.sender }
}

/**
 * NTF-005: the reminders due now (24 h and 2 h before each Confirmed booking), once each. Anything still failing
 * after its retry, and any error, is logged with the booking and counts only — never a phone token.
 */
export async function runReminders(
  env: Env,
  fetcher: typeof fetch = fetch,
  deps: ReminderDeps | 'not configured' = reminderDeps(env, fetcher),
  now: Date = new Date(),
): Promise<ReminderResult[] | 'not configured'> {
  if (deps === 'not configured') return deps
  const results = await sendReminders({ ...deps, now })
  for (const r of results)
    if (r.error) console.error(`reminder ${r.kind} ${r.bookingId}: error ${r.error}`)
    else if (r.failed > 0 || r.gone > 0)
      console.error(
        `reminder ${r.kind} ${r.bookingId}: ${String(r.sent)} sent, ${String(r.failed)} failed after retry` +
          `, ${String(r.gone)} phone(s) no longer registered`,
      )
  return results
}

/** NTF-006: what the morning summary needs. */
export interface SummaryDeps {
  store: SummaryStore
  sender: PushSender
}

export function summaryDeps(env: Env, fetcher: typeof fetch = fetch): SummaryDeps | 'not configured' {
  const b = backend(env, fetcher)
  return b === 'not configured' ? b : { store: restSummaryStore(b.fs), sender: b.sender }
}

/**
 * NTF-006: the owner's morning summary (08:00 parlour time on an open day), once a day. Anything still failing after
 * its retry, and any error, is logged with the date and counts only — never a phone token. null: nothing was due.
 */
export async function runMorningSummary(
  env: Env,
  fetcher: typeof fetch = fetch,
  deps: SummaryDeps | 'not configured' = summaryDeps(env, fetcher),
  now: Date = new Date(),
): Promise<SummaryResult | null | 'not configured'> {
  if (deps === 'not configured') return deps
  const r = await sendMorningSummary({ ...deps, now })
  if (r && !('closed' in r)) {
    if (r.error) console.error(`summary ${r.date}: error ${r.error}`)
    else if (r.failed > 0 || r.gone > 0)
      console.error(
        `summary ${r.date}: ${String(r.sent)} sent, ${String(r.failed)} failed after retry` +
          `, ${String(r.gone)} phone(s) no longer registered`,
      )
  }
  return r
}

/**
 * BKG-011: the cron job. Expires unanswered requests by this server's clock; does nothing (and says so) until
 * the service account (or, in development, the emulator) is configured.
 */
export async function runExpiry(
  env: Env,
  fetcher: typeof fetch = fetch,
  push: PushDeps | 'not configured' = pushDeps(env, fetcher),
  firestore: Firestore | 'not configured' = firestoreOf(backend(env, fetcher)),
): Promise<ExpiryResult | 'not configured'> {
  if (firestore === 'not configured') return firestore
  const result = await expireRequests(firestore, new Date())
  // NTF-004 AC-1: each expired request pushes its customer (its bell item was written in the same commit).
  if (push !== 'not configured')
    for (const id of result.expired) await pushAndLog(push, new Date(), 'system', id, 'expired')
  return result
}

const firestoreOf = (b: ReturnType<typeof backend>) => (b === 'not configured' ? b : b.fs)

const json = (status: number, body: unknown, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...extra } })

/** C-011, C-066: only the app's own address may call /api/* from a browser. */
function cors(request: Request, env: Env): Record<string, string> {
  const origin = request.headers.get('origin')
  return origin && env.ALLOWED_ORIGIN && origin === env.ALLOWED_ORIGIN
    ? { 'access-control-allow-origin': origin, vary: 'Origin' }
    : { vary: 'Origin' }
}

export function createWorker(deps: {
  keys: JWTVerifyGetKey
  push?: (env: Env) => PushDeps | 'not configured'
  now?: () => Date
}) {
  return {
    async fetch(request: Request, env: Env): Promise<Response> {
      const { pathname } = new URL(request.url)

      if (pathname === '/health') return json(200, { ok: true, version: env.VERSION ?? 'dev' })

      // Browser preflight for the app's calls: answered before sign-in checks (it carries no token by design).
      if (pathname.startsWith('/api/') && request.method === 'OPTIONS') {
        const allow = cors(request, env)
        if (!allow['access-control-allow-origin']) return new Response(null, { status: 403, headers: allow })
        return new Response(null, {
          status: 204,
          headers: {
            ...allow,
            'access-control-allow-methods': 'POST, GET',
            'access-control-allow-headers': 'authorization, content-type',
            'access-control-max-age': '86400',
          },
        })
      }

      if (pathname.startsWith('/api/')) {
        const allow = cors(request, env)
        const token = bearer(request.headers.get('authorization'))
        const result = token
          ? await verifyFirebaseToken(token, deps.keys, env.FIREBASE_PROJECT_ID)
          : 'invalid'
        if (result === 'unavailable') return json(503, { error: 'unavailable' }, allow)
        if (result === 'invalid') return json(401, { error: 'unauthorized' }, allow)
        if (pathname === '/api/whoami' && request.method === 'GET')
          return json(200, { uid: result.uid }, allow)
        // NTF-004: her app (or the owner's) asks for the push of a change it has just made.
        if (pathname === '/api/push' && request.method === 'POST') {
          let body: { bookingId?: unknown; kind?: unknown }
          try {
            body = (await request.json()) as typeof body
          } catch {
            return json(400, { error: 'bad request' }, allow)
          }
          if (typeof body.bookingId !== 'string' || typeof body.kind !== 'string')
            return json(400, { error: 'bad request' }, allow)
          const push = (deps.push ?? pushDeps)(env)
          if (push === 'not configured') return json(503, { error: 'not configured' }, allow)
          const r = await pushAndLog(
            push,
            deps.now?.() ?? new Date(),
            { uid: result.uid, authTime: result.authTime },
            body.bookingId,
            body.kind,
          )
          if (r === 'error') return json(503, { error: 'unavailable' }, allow)
          return r.status === 'refused'
            ? json(403, { error: 'forbidden' }, allow)
            : json(200, { sent: r.sent, failed: r.failed }, allow)
        }
        return json(404, { error: 'not found' }, allow)
      }

      return json(404, { error: 'not found' })
    },
  }
}

let keys: JWTVerifyGetKey | undefined

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    keys ??= firebaseKeys() // created once per isolate; jose caches the fetched keys
    return createWorker({ keys }).fetch(request, env)
  },
  // Every 15 minutes (wrangler.toml [triggers], C-090).
  // Only ctx.waitUntil is needed (typed locally, so the Node-typed tests compile this file too).
  scheduled(_event: unknown, env: Env, ctx: { waitUntil: (p: Promise<unknown>) => void }): void {
    // One backend for the run, so the three jobs share one service-account token (the free plan allows 50 requests
    // per run, NTF-006).
    const b = backend(env, fetch)
    const deps = <S>(store: (fs: Firestore) => S) =>
      b === 'not configured' ? b : { store: store(b.fs), sender: b.sender }
    ctx.waitUntil(
      runExpiry(env, fetch, deps(restPushStore), firestoreOf(b))
        .then((r) => {
          if (r === 'not configured') console.log('expiry: not configured')
          else {
            console.log(
              `expiry: ${String(r.expired.length)} expired, ${String(r.movesExpired.length)} reschedule requests withdrawn`,
            )
            for (const f of r.failed) console.error(`expiry failed for ${f.id}: ${f.error}`)
          }
        })
        .catch((e: unknown) => {
          // Messages carry only statuses, never the secret.
          console.error(`expiry failed: ${e instanceof Error ? e.message : 'unknown'}`)
        }),
    )
    // NTF-005: appointment reminders, independent of the expiry run (one failing never stops the other).
    ctx.waitUntil(
      runReminders(env, fetch, deps(restReminderStore))
        .then((r) => {
          console.log(
            r === 'not configured' ? 'reminders: not configured' : `reminders: ${String(r.length)} sent`,
          )
        })
        .catch((e: unknown) => {
          console.error(`reminders failed: ${e instanceof Error ? e.message : 'unknown'}`)
        }),
    )
    // NTF-006: the owner's morning summary, independent of the other two.
    ctx.waitUntil(
      runMorningSummary(env, fetch, deps(restSummaryStore))
        .then((r) => {
          if (r === 'not configured') console.log('summary: not configured')
          else if (r)
            console.log('closed' in r ? `summary ${r.date}: closed today` : `summary ${r.date}: sent`)
        })
        .catch((e: unknown) => {
          console.error(`summary failed: ${e instanceof Error ? e.message : 'unknown'}`)
        }),
    )
  },
}
