import { vi } from 'vitest'
import type { AuthBackend, AuthUser } from '../auth/backend'

export type FakeAuth = AuthBackend & {
  emit: (u: AuthUser | null) => void
  /** Simulates another device pressing "Sign out everywhere". */
  revokeSessions: () => void
}

/**
 * A controllable stand-in for Firebase Auth + the users/{uid} role lookup. Like onAuthStateChanged,
 * a new listener immediately receives the current user (once one has been emitted).
 */
export function fakeAuth(roles: Record<string, string | null> = { owner: 'owner' }): FakeAuth {
  // like onAuthStateChanged, any number of listeners (the bell and LanguageSync both watch)
  const listeners = new Set<(u: AuthUser | null) => void>()
  let current: AuthUser | null | undefined
  const revoked = new Set<() => void>()
  const emit = (u: AuthUser | null) => {
    current = u
    ;[...listeners].forEach((cb) => {
      cb(u)
    })
  }
  return {
    watch(cb) {
      listeners.add(cb)
      if (current !== undefined) cb(current)
      return () => {
        listeners.delete(cb)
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
    signInWithGoogle: vi.fn(async () => {
      await Promise.resolve()
      const linked = current?.isAnonymous === true
      const user = {
        uid: linked && current ? current.uid : 'priya-google',
        email: 'priya@example.com',
        name: 'Priya Sharma',
      }
      // Like Firebase: linking keeps the same user, so onAuthStateChanged does NOT fire.
      if (linked) current = user
      else emit(user)
      return { user, displayName: 'Priya Sharma', linked }
    }),
    continueWithExistingGoogle: vi.fn(async () => {
      await Promise.resolve()
      const user = { uid: 'priya-google', email: 'priya@example.com', name: 'Priya Sharma' }
      emit(user)
      return { user, displayName: 'Priya Sharma', linked: false }
    }),
    role: vi.fn((uid: string) => Promise.resolve(roles[uid] ?? null)),
    signOutEverywhere: vi.fn(() => Promise.resolve()),
    watchSessionCutoff: vi.fn((_uid: string, onRevoked: () => void) => {
      revoked.add(onRevoked)
      return () => {
        revoked.delete(onRevoked)
      }
    }),
    clearLocalData: vi.fn(() => Promise.resolve()),
    emit,
    revokeSessions: () => {
      ;[...revoked].forEach((cb) => {
        cb()
      })
    },
  }
}

/** A fake backend where the owner is already signed in. */
export function signedInOwner(): FakeAuth {
  const auth = fakeAuth()
  auth.emit({ uid: 'owner', email: 'owner@parlour.test' })
  return auth
}
