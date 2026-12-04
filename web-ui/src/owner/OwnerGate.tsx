import { useContext, useMemo } from 'react'
import { Navigate } from 'react-router'
import { AuthBackendContext } from '../auth/backend'
import { firebaseBackend } from '../auth/firebaseBackend'
import { useAuth } from '../auth/useAuth'
import { ErrorState, Skeleton } from '../ui'
import { OwnerLayout } from './OwnerLayout'
import { OwnerSignIn } from './OwnerSignIn'

/**
 * Guards every /owner route (ACC-001). Signed out — or only an anonymous guest session (D-008), which
 * is not an account — → sign-in screen. Signed in with an account that is not the owner
 * (`users/{uid}.role` in the database) → customer home; the owner pages are never rendered, so no
 * admin data is loaded. Role could not be read → an error with Try again (never a guess). Owner → the
 * owner layout.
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
  if (auth.status === 'error')
    return (
      <main className="mx-auto max-w-content p-4" data-area="owner-area">
        <ErrorState
          title="Couldn't check your account."
          message="Check your connection and try again."
          onRetry={auth.retry}
        />
      </main>
    )
  if (auth.status === 'signedOut' || auth.user.isAnonymous) return <OwnerSignIn backend={backend} />
  if (!auth.isOwner) return <Navigate to="/" replace />
  return <OwnerLayout />
}
