import { useContext, useEffect, useMemo, useState } from 'react'
import { AuthBackendContext, type AuthBackend } from '../auth/backend'
import { firebaseBackend } from '../auth/firebaseBackend'

/** The session on this phone (guest or Google), or null — without the owner-role lookup useAuth does. */
export function useSessionUid(): string | null | undefined {
  const injected = useContext(AuthBackendContext)
  const backend = useMemo<AuthBackend | null>(() => {
    try {
      return injected ?? firebaseBackend()
    } catch {
      return null
    }
  }, [injected])
  const [uid, setUid] = useState<string | null | undefined>(undefined)
  useEffect(() => {
    if (!backend) return
    try {
      return backend.watch((u) => {
        setUid(u?.uid ?? null)
      })
    } catch {
      // Firebase could not start (no configuration): no bell.
      return undefined
    }
  }, [backend])
  return uid
}
