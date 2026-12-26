// BKG-011: sign in to Google as the Worker's service account (C-044). Kept apart from expire.ts so that module has
// no dependencies and the web app's tests can run it against the emulator.
import { importPKCS8, SignJWT } from 'jose'

/**
 * An OAuth access token for a service account (its JSON key, as stored in the Worker secret), with access to
 * Firestore and Cloud Messaging only. Google's documented JWT-bearer flow.
 */
export async function serviceAccountToken(json: string, fetcher: typeof fetch = fetch): Promise<string> {
  let sa: { client_email: string; private_key: string }
  try {
    sa = JSON.parse(json) as typeof sa
  } catch {
    // Never echo any part of the secret.
    throw new Error('service account JSON invalid')
  }
  const key = await importPKCS8(sa.private_key, 'RS256')
  // Firestore (BKG-011, NTF-004 reads) and Cloud Messaging (NTF-004 sends) — nothing else.
  const assertion = await new SignJWT({
    scope: 'https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/firebase.messaging',
  })
    .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
    .setIssuer(sa.client_email)
    .setAudience('https://oauth2.googleapis.com/token')
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(key)
  const res = await fetcher('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }).toString(),
  })
  if (!res.ok) throw new Error(`token request failed: ${String(res.status)}`)
  return ((await res.json()) as { access_token: string }).access_token
}
