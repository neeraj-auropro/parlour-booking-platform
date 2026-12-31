import { useContext, useEffect, useMemo, useState } from 'react'
import { Navigate, useSearchParams } from 'react-router'
import { replaceLocation } from '../app/reload'
import { AuthBackendContext } from '../auth/backend'
import { firebaseBackend } from '../auth/firebaseBackend'
import { useAuth } from '../auth/useAuth'
import { ErrorState, Skeleton } from '../ui'
import { OwnerLayout } from './OwnerLayout'
import { FixedLanguage } from '../i18n/I18nProvider'
import { OwnerSignIn } from './OwnerSignIn'

/**
 * Guards every /owner route (ACC-001). Signed out — or only an anonymous guest session (D-008), which
 * is not an account — → sign-in screen. Signed in with an account that is not the owner
 * (`users/{uid}.role` in the database) → customer home; the owner pages are never rendered, so no
 * admin data is loaded. Role could not be read → an error with Try again (never a guess). Owner → the
 * owner layout.
 */
const SIGNED_OUT_PARAM = 'signedout'

export function OwnerGate() {
  // LNG-001 (Q3): the owner area and owner sign-in stay English (lang="en") whatever language a customer chose on
  // this phone, until LNG-003 translates them and gives the owner her own choice.
  return (
    <FixedLanguage lang="en">
      <OwnerArea />
    </FixedLanguage>
  )
}

function OwnerArea() {
  const injected = useContext(AuthBackendContext)
  const backend = useMemo(() => injected ?? firebaseBackend(), [injected])
  const auth = useAuth(backend)
  const [params] = useSearchParams()
  const [revoked, setRevoked] = useState(false)
  const ownerUid = auth.status === 'signedIn' && auth.isOwner ? auth.user.uid : null

  // ACC-002 AC-2: if any phone signs out everywhere, this session ends at once — sign out, clear the
  // cached data (V-1) and reload to the sign-in screen, which says why.
  useEffect(() => {
    if (!ownerUid) return
    return backend.watchSessionCutoff(ownerUid, () => {
      setRevoked(true)
      void backend
        .signOut()
        .catch(() => undefined)
        .then(() => backend.clearLocalData())
        .catch(() => undefined)
        .finally(() => {
          replaceLocation(`/owner?${SIGNED_OUT_PARAM}=all`)
        })
    })
  }, [backend, ownerUid])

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
  const notice =
    revoked || params.get(SIGNED_OUT_PARAM) === 'all' ? 'You were signed out on all devices.' : undefined
  if (revoked || auth.status === 'signedOut' || auth.user.isAnonymous)
    return <OwnerSignIn backend={backend} notice={notice} />
  if (!auth.isOwner) return <Navigate to="/" replace />
  return (
    <AuthBackendContext.Provider value={backend}>
      <OwnerLayout />
    </AuthBackendContext.Provider>
  )
}
