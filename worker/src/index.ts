// Cloudflare Worker (FND-008): server-side jobs for the parlour app (push, cron) will live here.
// Every /api/* route requires a valid Firebase ID token; /health is public.
import type { JWTVerifyGetKey } from 'jose'
import { bearer, firebaseKeys, verifyFirebaseToken } from './auth'

export interface Env {
  /** Public: the Firebase project whose ID tokens are accepted (wrangler.toml [vars]). */
  FIREBASE_PROJECT_ID: string
  /** Set at deploy time: wrangler deploy --var VERSION:<git sha>. */
  VERSION?: string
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
}
