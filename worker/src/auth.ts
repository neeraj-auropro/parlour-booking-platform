import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose'

/** Google's public keys for Firebase ID tokens. */
export const FIREBASE_JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'

export function firebaseKeys(): JWTVerifyGetKey {
  return createRemoteJWKSet(new URL(FIREBASE_JWKS_URL))
}

/**
 * Verifies a Firebase ID token (FND-008 V-1): RS256 signature by Google's key, audience = the
 * project, issuer = securetoken for the project, not expired, and a non-empty subject (the uid).
 * Returns the uid, or null if anything is wrong — callers answer 401 without saying why.
 */
export async function verifyFirebaseToken(
  token: string,
  keys: JWTVerifyGetKey,
  projectId: string,
): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(token, keys, {
      algorithms: ['RS256'],
      audience: projectId,
      issuer: `https://securetoken.google.com/${projectId}`,
    })
    return typeof payload.sub === 'string' && payload.sub !== '' ? payload.sub : null
  } catch {
    return null
  }
}

/** The bearer token from an Authorization header, or null. */
export function bearer(header: string | null): string | null {
  const m = /^Bearer (\S+)$/.exec(header ?? '')
  return m ? m[1] : null
}
