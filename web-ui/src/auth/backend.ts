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
}

/** Lets tests (and later stories) supply the backend; null means "use Firebase". */
export const AuthBackendContext = createContext<AuthBackend | null>(null)
