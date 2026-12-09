import { createContext } from 'react'

export interface AuthUser {
  uid: string
  email: string | null
  /** An anonymous guest session (D-008) — not an account. */
  isAnonymous?: boolean
  /** The name on her Google profile, if any (ACC-004). */
  name?: string | null
}

/** Result of "Continue with Google" (ACC-004). */
export interface GoogleSignIn {
  user: AuthUser
  displayName: string | null
  /** True when her anonymous guest session on this phone was upgraded (same uid, C-012 option 1). */
  linked: boolean
}

/** What the app needs from authentication (ACC-001). Firebase implements it; tests fake it. */
export interface AuthBackend {
  /** Calls `cb` with the current user now and on every change; returns an unsubscribe function. */
  watch: (cb: (user: AuthUser | null) => void) => () => void
  /** Rejects with an error carrying a Firebase `code` on failure. */
  signIn: (email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
  /** Signs in anonymously as a guest (D-008) and returns that user. */
  signInGuest: () => Promise<AuthUser>
  /**
   * ACC-004: Google pop-up. A guest session on this phone is upgraded in place (same uid, so her guest
   * bookings stay hers — C-012). If that Google account already exists it rejects with
   * `auth/credential-already-in-use` and changes nothing: she decides (continueWithExistingGoogle).
   * Rejects with a Firebase `code` (e.g. auth/popup-closed-by-user).
   */
  signInWithGoogle: () => Promise<GoogleSignIn>
  /** ACC-004: after `auth/credential-already-in-use`, she chose "Sign in anyway" — leaves the guest session. */
  continueWithExistingGoogle: () => Promise<GoogleSignIn>
  /** The `role` field of users/{uid}, or null if there is none. */
  role: (uid: string) => Promise<string | null>
  /** ACC-002: moves users/{uid}.sessionsValidAfter to the server time, ending every owner session. */
  signOutEverywhere: () => Promise<void>
  /**
   * ACC-002: calls `onRevoked` once if this session signed in before users/{uid}.sessionsValidAfter
   * (now or later, e.g. when another phone signs out everywhere). Returns an unsubscribe function.
   */
  watchSessionCutoff: (uid: string, onRevoked: () => void) => () => void
  /** ACC-002 V-1: removes cached app data from this device (Firestore cache, `parlour:` storage keys). */
  clearLocalData: () => Promise<void>
}

/** Lets tests (and later stories) supply the backend; null means "use Firebase". */
export const AuthBackendContext = createContext<AuthBackend | null>(null)
