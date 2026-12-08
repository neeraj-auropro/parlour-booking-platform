import { createContext } from 'react'

export interface AuthUser {
  uid: string
  email: string | null
  /** An anonymous guest session (D-008) — not an account. */
  isAnonymous?: boolean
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
