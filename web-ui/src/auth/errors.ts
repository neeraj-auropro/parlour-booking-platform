// Plain sign-in messages (ACC-001 V-2). Every credential problem gets the SAME message, so the
// screen never reveals whether an email address has an account.

const CREDENTIAL_ERRORS = new Set([
  'auth/invalid-credential',
  'auth/invalid-login-credentials',
  'auth/wrong-password',
  'auth/user-not-found',
  'auth/invalid-email',
  'auth/missing-password',
  'auth/user-disabled',
])

export function signInMessage(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code
  if (typeof code === 'string' && CREDENTIAL_ERRORS.has(code)) return 'Email or password is incorrect.'
  if (code === 'auth/too-many-requests') return 'Too many attempts. Please wait a minute and try again.'
  return "Couldn't sign in. Check your connection and try again."
}
