// FND-008: the Worker refuses unauthenticated requests and verifies Firebase ID tokens fully.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWK } from 'jose'
import { beforeAll, describe, expect, it } from 'vitest'
import { verifyFirebaseToken } from '../src/auth'
import { createWorker, type Env } from '../src/index'

const WORKER = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PROJECT = 'demo-parlour'
const ENV: Env = { FIREBASE_PROJECT_ID: PROJECT, VERSION: 'abc1234' }

type Keys = Awaited<ReturnType<typeof generateKeyPair>>
let good: Keys
let other: Keys
let worker: ReturnType<typeof createWorker>

beforeAll(async () => {
  good = await generateKeyPair('RS256')
  other = await generateKeyPair('RS256')
  const jwk: JWK = { ...(await exportJWK(good.publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' }
  worker = createWorker({ keys: createLocalJWKSet({ keys: [jwk] }) })
})

interface TokenOptions {
  key?: Keys['privateKey']
  aud?: string
  iss?: string
  sub?: string
  expiresIn?: string | number
  alg?: string
  kid?: string | null
  iat?: number
  authTime?: number | null
}

async function token(o: TokenOptions = {}) {
  const now = Math.floor(Date.now() / 1000)
  const claims = o.authTime === null ? {} : { auth_time: o.authTime ?? now - 60 }
  const header = o.kid === null ? { alg: o.alg ?? 'RS256' } : { alg: o.alg ?? 'RS256', kid: o.kid ?? 'k1' }
  return new SignJWT(claims)
    .setProtectedHeader(header)
    .setIssuer(o.iss ?? `https://securetoken.google.com/${PROJECT}`)
    .setAudience(o.aud ?? PROJECT)
    .setSubject(o.sub ?? 'customer-uid')
    .setIssuedAt(o.iat ?? now - 60)
    .setExpirationTime(o.expiresIn ?? '1h')
    .sign(o.key ?? good.privateKey)
}

const inFuture = () => Math.floor(Date.now() / 1000) + 600

async function call(pathname: string, auth?: string) {
  const headers = auth ? { authorization: auth } : undefined
  const res = await worker.fetch(new Request(`https://worker.test${pathname}`, { headers }), ENV)
  return { status: res.status, body: (await res.json()) as Record<string, unknown> }
}

describe('worker', () => {
  it('AC-1: a protected endpoint refuses a request without a valid token with 401', async () => {
    expect(await call('/api/whoami')).toEqual({ status: 401, body: { error: 'unauthorized' } })
    expect((await call('/api/whoami', `Basic ${await token()}`)).status).toBe(401)
    expect((await call('/api/whoami', 'Bearer not-a-jwt')).status).toBe(401)
    expect(await call('/api/whoami', `Bearer ${await token()}`)).toEqual({
      status: 200,
      body: { uid: 'customer-uid' },
    })
  })

  it('AC-2: /health returns OK with the deployed version', async () => {
    expect(await call('/health')).toEqual({ status: 200, body: { ok: true, version: 'abc1234' } })
    const res = await worker.fetch(new Request('https://worker.test/health'), {
      FIREBASE_PROJECT_ID: PROJECT,
    })
    expect(await res.json()).toEqual({ ok: true, version: 'dev' })
  })

  it('V-1: a token signed with the wrong key is refused', async () => {
    expect((await call('/api/whoami', `Bearer ${await token({ key: other.privateKey })}`)).status).toBe(401)
  })

  it('V-1: a token for another project (audience) is refused', async () => {
    expect(
      (await call('/api/whoami', `Bearer ${await token({ aud: 'someone-elses-project' })}`)).status,
    ).toBe(401)
  })

  it('V-1: a token from the wrong issuer is refused', async () => {
    const iss = 'https://securetoken.google.com/someone-elses-project'
    expect((await call('/api/whoami', `Bearer ${await token({ iss })}`)).status).toBe(401)
  })

  it('V-1: an expired token is refused', async () => {
    const expired = await token({ expiresIn: Math.floor(Date.now() / 1000) - 10 })
    expect((await call('/api/whoami', `Bearer ${expired}`)).status).toBe(401)
  })

  it('V-1: a token without a subject (user id) is refused', async () => {
    const noSub = await token({ sub: '' }) // jose itself accepts sub "", so our check must catch it
    expect((await call('/api/whoami', `Bearer ${noSub}`)).status).toBe(401)
    const jwk: JWK = { ...(await exportJWK(good.publicKey)), kid: 'k1', alg: 'RS256' }
    expect(await verifyFirebaseToken(noSub, createLocalJWKSet({ keys: [jwk] }), PROJECT)).toBe('invalid')
  })

  it('V-1: a subject longer than 128 characters is refused', async () => {
    expect((await call('/api/whoami', `Bearer ${await token({ sub: 'x'.repeat(129) })}`)).status).toBe(401)
    expect((await call('/api/whoami', `Bearer ${await token({ sub: 'x'.repeat(128) })}`)).status).toBe(200)
  })

  it('V-1: a token without a key id (kid) is refused', async () => {
    expect((await call('/api/whoami', `Bearer ${await token({ kid: null })}`)).status).toBe(401)
  })

  it('V-1: a token issued in the future is refused', async () => {
    expect((await call('/api/whoami', `Bearer ${await token({ iat: inFuture() })}`)).status).toBe(401)
  })

  it('V-1: a token without auth_time, or with auth_time in the future, is refused', async () => {
    expect((await call('/api/whoami', `Bearer ${await token({ authTime: null })}`)).status).toBe(401)
    expect((await call('/api/whoami', `Bearer ${await token({ authTime: inFuture() })}`)).status).toBe(401)
  })

  it('V-1: when Google keys cannot be fetched the answer is 503, not 401', async () => {
    const outage = createWorker({
      keys: () => Promise.reject(new TypeError('fetch failed')),
    })
    const res = await outage.fetch(
      new Request('https://worker.test/api/whoami', {
        headers: { authorization: `Bearer ${await token()}` },
      }),
      ENV,
    )
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ error: 'unavailable' })
  })

  it('V-1: a token signed with another algorithm is refused', async () => {
    const hs = new TextEncoder().encode('a-shared-secret-that-is-long-enough-32b')
    const forged = await new SignJWT({})
      .setProtectedHeader({ alg: 'HS256', kid: 'k1' })
      .setIssuer(`https://securetoken.google.com/${PROJECT}`)
      .setAudience(PROJECT)
      .setSubject('customer-uid')
      .setExpirationTime('1h')
      .sign(hs)
    expect((await call('/api/whoami', `Bearer ${forged}`)).status).toBe(401)
  })

  it('V-2: no secrets in the worker files; config holds only public values', () => {
    const toml = readFileSync(path.join(WORKER, 'wrangler.toml'), 'utf8')
    const vars = /\[vars\]([\s\S]*?)(\n\[|$)/.exec(toml)?.[1] ?? ''
    const keys = [...vars.matchAll(/^\s*([A-Z0-9_]+)\s*=/gm)].map((m) => m[1])
    expect(keys).toEqual(['FIREBASE_PROJECT_ID'])
    const files = (dir: string): string[] =>
      readdirSync(dir).flatMap((n) => {
        const p = path.join(dir, n)
        if (['node_modules', '.wrangler', 'dist'].includes(n)) return []
        return statSync(p).isDirectory() ? files(p) : [p]
      })
    const secretish = /-----BEGIN [A-Z ]*PRIVATE KEY-----|AIza[0-9A-Za-z_-]{20,}|"private_key"\s*:/
    const offenders = files(WORKER)
      .filter((f) => /\.(ts|js|json|toml|md)$/.test(f) && !f.endsWith('package-lock.json'))
      .filter((f) => secretish.test(readFileSync(f, 'utf8')))
    expect(offenders.map((f) => path.relative(WORKER, f))).toEqual([])
    expect(readFileSync(path.join(WORKER, '..', '.gitignore'), 'utf8')).toMatch(/^\.dev\.vars$/m)
  })
})
