import { useEffect, useState } from 'react'
import type { AuthBackend, AuthUser } from './backend'

export type AuthState =
  { status: 'loading' } | { status: 'signedOut' } | { status: 'signedIn'; user: AuthUser; isOwner: boolean }

/**
 * The current user and whether they are the owner. "Owner" means `users/{uid}.role === 'owner'` in
 * the database — a signed-in session alone is never enough (ACC-001 V-1).
 */
export function useAuth(backend: AuthBackend): AuthState {
  const [state, setState] = useState<AuthState>({ status: 'loading' })
  useEffect(() => {
    let current = 0
    const stop = backend.watch((user) => {
      const ticket = ++current
      if (!user) {
        setState({ status: 'signedOut' })
        return
      }
      setState({ status: 'loading' })
      backend
        .role(user.uid)
        .then((role) => {
          if (ticket === current) setState({ status: 'signedIn', user, isOwner: role === 'owner' })
        })
        .catch(() => {
          if (ticket === current) setState({ status: 'signedIn', user, isOwner: false })
        })
    })
    return () => {
      current = -1
      stop()
    }
  }, [backend])
  return state
}
