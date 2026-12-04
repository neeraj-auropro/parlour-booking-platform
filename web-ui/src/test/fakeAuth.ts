import { vi } from 'vitest'
import type { AuthBackend, AuthUser } from '../auth/backend'

export type FakeAuth = AuthBackend & { emit: (u: AuthUser | null) => void }

/**
 * A controllable stand-in for Firebase Auth + the users/{uid} role lookup. Like onAuthStateChanged,
 * a new listener immediately receives the current user (once one has been emitted).
 */
export function fakeAuth(roles: Record<string, string | null> = { owner: 'owner' }): FakeAuth {
  let listener: ((u: AuthUser | null) => void) | undefined
  let current: AuthUser | null | undefined
  const emit = (u: AuthUser | null) => {
    current = u
    listener?.(u)
  }
  return {
    watch(cb) {
      listener = cb
      if (current !== undefined) cb(current)
      return () => {
        listener = undefined
      }
    },
    signIn: vi.fn(async (email: string) => {
      await Promise.resolve()
      emit({ uid: email.split('@')[0], email })
    }),
    signOut: vi.fn(async () => {
      await Promise.resolve()
      emit(null)
    }),
    signInGuest: vi.fn(async () => {
      await Promise.resolve()
      const guest = { uid: 'guest-new', email: null, isAnonymous: true }
      emit(guest)
      return guest
    }),
    role: vi.fn((uid: string) => Promise.resolve(roles[uid] ?? null)),
    emit,
  }
}

/** A fake backend where the owner is already signed in. */
export function signedInOwner(): FakeAuth {
  const auth = fakeAuth()
  auth.emit({ uid: 'owner', email: 'owner@parlour.test' })
  return auth
}
