import { useEffect, useState } from 'react'
import type { AuthBackend, AuthUser } from './backend'

export type AuthState =
  | { status: 'loading' }
  | { status: 'signedOut' }
  | { status: 'signedIn'; user: AuthUser; isOwner: boolean }
  /** The role could not be read (offline, network). Never treated as "owner" or "not owner". */
  | { status: 'error'; retry: () => void }

/**
 * The current user and whether they are the owner. "Owner" means `users/{uid}.role === 'owner'` in
 * the database — a signed-in session alone is never enough (ACC-001 V-1). Anonymous guest sessions
 * (D-008) are never the owner and their role is not looked up.
 */
export function useAuth(backend: AuthBackend): AuthState {
  const [state, setState] = useState<AuthState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let current = 0
    const stop = backend.watch((user) => {
      const ticket = ++current
      if (!user) {
        setState({ status: 'signedOut' })
        return
      }
      if (user.isAnonymous) {
        setState({ status: 'signedIn', user, isOwner: false })
        return
      }
      setState({ status: 'loading' })
      backend
        .role(user.uid)
        .then((role) => {
          if (ticket === current) setState({ status: 'signedIn', user, isOwner: role === 'owner' })
        })
        .catch(() => {
          if (ticket === current)
            setState({
              status: 'error',
              retry: () => {
                setAttempt((n) => n + 1)
              },
            })
        })
    })
    return () => {
      current = -1
      stop()
    }
  }, [backend, attempt])
  return state
}
