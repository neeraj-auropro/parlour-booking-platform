// Cloudflare Worker (FND-008): server-side jobs for the parlour app (push, cron) will live here.
// Every /api/* route requires a valid Firebase ID token; /health is public.
import type { JWTVerifyGetKey } from 'jose'
import { bearer, firebaseKeys, verifyFirebaseToken } from './auth'
import { expireRequests, firestoreRest, type ExpiryResult } from '../../web-ui/src/shared/expireRequests'
import { serviceAccountToken } from './serviceAccount'

export interface Env {
  /** Public: the Firebase project whose ID tokens are accepted (wrangler.toml [vars]). */
  FIREBASE_PROJECT_ID: string
  /** Set at deploy time: wrangler deploy --var VERSION:<git sha>. */
  VERSION?: string
  /** Secret (wrangler secret put): the service account's JSON key, for Firestore writes (BKG-011, C-044). */
  FIREBASE_SERVICE_ACCOUNT?: string
  /** Development only (.dev.vars): talk to the Firestore emulator instead, as its admin. */
  FIRESTORE_EMULATOR_HOST?: string
}

/**
 * BKG-011: the cron job. Expires unanswered requests by this server's clock; does nothing (and says so) until
 * the service account (or, in development, the emulator) is configured.
 */
export async function runExpiry(
  env: Env,
  fetcher: typeof fetch = fetch,
): Promise<ExpiryResult | 'not configured'> {
  const path = `/v1/projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents`
  const sa = env.FIREBASE_SERVICE_ACCOUNT
  if (env.FIRESTORE_EMULATOR_HOST)
    return expireRequests(
      firestoreRest({
        base: `http://${env.FIRESTORE_EMULATOR_HOST}${path}`,
        token: () => Promise.resolve('owner'),
        fetch: fetcher,
      }),
      new Date(),
    )
  if (!sa) return 'not configured'
  let token: Promise<string> | undefined
  return expireRequests(
    firestoreRest({
      base: `https://firestore.googleapis.com${path}`,
      token: () => (token ??= serviceAccountToken(sa, fetcher)),
      fetch: fetcher,
    }),
    new Date(),
  )
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

export function createWorker(deps: { keys: JWTVerifyGetKey }) {
  return {
    async fetch(request: Request, env: Env): Promise<Response> {
      const { pathname } = new URL(request.url)

      if (pathname === '/health') return json(200, { ok: true, version: env.VERSION ?? 'dev' })

      if (pathname.startsWith('/api/')) {
        const token = bearer(request.headers.get('authorization'))
        const result = token
          ? await verifyFirebaseToken(token, deps.keys, env.FIREBASE_PROJECT_ID)
          : 'invalid'
        if (result === 'unavailable') return json(503, { error: 'unavailable' })
        if (result === 'invalid') return json(401, { error: 'unauthorized' })
        if (pathname === '/api/whoami' && request.method === 'GET') return json(200, { uid: result.uid })
        return json(404, { error: 'not found' })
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
  // Every 5 minutes (wrangler.toml [triggers]).
  // Only ctx.waitUntil is needed (typed locally, so the Node-typed tests compile this file too).
  scheduled(_event: unknown, env: Env, ctx: { waitUntil: (p: Promise<unknown>) => void }): void {
    ctx.waitUntil(
      runExpiry(env)
        .then((r) => {
          if (r === 'not configured') console.log('expiry: not configured')
          else {
            console.log(`expiry: ${String(r.expired.length)} expired`)
            for (const f of r.failed) console.error(`expiry failed for ${f.id}: ${f.error}`)
          }
        })
        .catch((e: unknown) => {
          // Messages carry only statuses, never the secret.
          console.error(`expiry failed: ${e instanceof Error ? e.message : 'unknown'}`)
        }),
    )
  },
}
