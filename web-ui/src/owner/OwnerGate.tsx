import { useContext, useMemo } from 'react'
import { Navigate } from 'react-router'
import { AuthBackendContext } from '../auth/backend'
import { firebaseBackend } from '../auth/firebaseBackend'
import { useAuth } from '../auth/useAuth'
import { Skeleton } from '../ui'
import { OwnerLayout } from './OwnerLayout'
import { OwnerSignIn } from './OwnerSignIn'

/**
 * Guards every /owner route (ACC-001). Signed out → sign-in screen. Signed in but not the owner
 * (`users/{uid}.role` in the database) → customer home; the owner pages are never rendered, so no
 * admin data is loaded. Owner → the owner layout.
 */
export function OwnerGate() {
  const injected = useContext(AuthBackendContext)
  const backend = useMemo(() => injected ?? firebaseBackend(), [injected])
  const auth = useAuth(backend)

  if (auth.status === 'loading')
    return (
      <main className="mx-auto max-w-content p-4" data-area="owner-area">
        <Skeleton label="Loading" />
      </main>
    )
  if (auth.status === 'signedOut') return <OwnerSignIn backend={backend} />
  if (!auth.isOwner) return <Navigate to="/" replace />
  return <OwnerLayout />
}
