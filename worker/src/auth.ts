import { createRemoteJWKSet, decodeProtectedHeader, errors, jwtVerify, type JWTVerifyGetKey } from 'jose'

/** Google's public keys for Firebase ID tokens. */
export const FIREBASE_JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'

/** Seconds of clock difference tolerated for "issued at" and "auth time". */
const LEEWAY = 5

export function firebaseKeys(): JWTVerifyGetKey {
  return createRemoteJWKSet(new URL(FIREBASE_JWKS_URL))
}

/** A valid token's user and when she signed in (`auth_time`): "sign out everywhere" ends sessions from before it. */
export type Verification = { uid: string; authTime: Date } | 'invalid' | 'unavailable'

/**
 * Verifies a Firebase ID token as Google documents it (FND-008 V-1): header `alg` RS256 with a
 * `kid`; signature by Google's key; `aud` = the project; `iss` = securetoken for the project; `exp`
 * in the future; `iat` and `auth_time` in the past; `sub` non-empty and at most 128 characters.
 * If Google's keys cannot be fetched the answer is 'unavailable' (callers send 503), never 'invalid'.
 */
export async function verifyFirebaseToken(
  token: string,
  keys: JWTVerifyGetKey,
  projectId: string,
): Promise<Verification> {
  // A malformed token is simply invalid (jose throws a plain TypeError here, not a JOSEError).
  let header: ReturnType<typeof decodeProtectedHeader>
  try {
    header = decodeProtectedHeader(token)
  } catch {
    return 'invalid'
  }
  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || header.kid === '') return 'invalid'
  try {
    const { payload } = await jwtVerify(token, keys, {
      algorithms: ['RS256'],
      audience: projectId,
      issuer: `https://securetoken.google.com/${projectId}`,
      clockTolerance: LEEWAY,
    })
    const now = Math.floor(Date.now() / 1000)
    const authTime = payload.auth_time
    if (typeof payload.iat !== 'number' || payload.iat > now + LEEWAY) return 'invalid'
    if (typeof authTime !== 'number' || authTime > now + LEEWAY) return 'invalid'
    if (typeof payload.sub !== 'string' || payload.sub === '' || payload.sub.length > 128) return 'invalid'
    return { uid: payload.sub, authTime: new Date(authTime * 1000) }
  } catch (e) {
    // A timeout, or a non-jose error (network failure fetching Google's keys), is an outage.
    const outage = e instanceof errors.JWKSTimeout || !(e instanceof errors.JOSEError)
    return outage ? 'unavailable' : 'invalid'
  }
}

/** The bearer token from an Authorization header, or null. */
export function bearer(header: string | null): string | null {
  const m = /^Bearer (\S+)$/.exec(header ?? '')
  return m ? m[1] : null
}
