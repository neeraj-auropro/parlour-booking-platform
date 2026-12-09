import { useContext, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { AuthBackendContext, type AuthUser } from '../auth/backend'
import { firebaseBackend } from '../auth/firebaseBackend'
import { CustomerStoreContext } from '../booking/customerStore'
import { firebaseCustomerStore } from '../booking/firebaseCustomerStore'
import { Button, Skeleton } from '../ui'
import { ConfirmNumber, ExistingAccount, SignInNotice } from './google'
import { Profile } from './Profile'
import { useGoogleSignIn } from './useGoogleSignIn'

/**
 * Me tab (prototype `#sign-in`, ACC-004). Not signed in with Google (no session, or only a guest
 * session) → "Rebook in two taps" with Continue with Google / Continue as guest. Signed in → who she
 * is; the full profile screen is ACC-005.
 */
export default function MePage() {
  const injectedAuth = useContext(AuthBackendContext)
  const injectedStore = useContext(CustomerStoreContext)
  const auth = useMemo(() => injectedAuth ?? firebaseBackend(), [injectedAuth])
  const store = useMemo(() => injectedStore ?? firebaseCustomerStore(), [injectedStore])
  const [user, setUser] = useState<AuthUser | null | undefined>(undefined)
  useEffect(() => auth.watch(setUser), [auth])
  const google = useGoogleSignIn(auth, store, (r) => {
    setUser(r.user)
  })

  if (user === undefined) return <Skeleton label="Loading" />

  // Signed in with Google (and nothing left to confirm) → her profile (ACC-005).
  if (user && !user.isAnonymous && !google.confirm && !google.existing)
    return (
      <>
        {(google.notice || google.error) && <SignInNotice google={google} />}
        <Profile key={user.uid} user={user} auth={auth} store={store} />
      </>
    )

  const account = user && !user.isAnonymous
  return (
    <section className="flex flex-col gap-4">
      <h1 className="font-heading text-heading">{account ? 'Me' : 'Sign in'}</h1>
      {account ? (
        <div className="flex flex-col gap-3 rounded-card border border-line bg-surface p-5 shadow-card">
          <p className="text-muted">Your profile arrives with ACC-005.</p>
        </div>
      ) : (
        <div className="flex flex-col gap-4 rounded-card border border-line bg-surface p-5 text-center shadow-card">
          <h2 className="font-heading text-title">Rebook in two taps</h2>
          <p className="text-muted">
            Sign in to see your bookings and get reminders. You can always book as a guest.
          </p>
          <Button
            block
            loading={google.busy}
            onClick={() => {
              void google.start()
            }}
          >
            Continue with Google
          </Button>
          <Link
            to="/menu"
            className="min-h-tap inline-flex items-center justify-center rounded-round px-5 font-semibold text-primary"
          >
            Continue as guest
          </Link>
        </div>
      )}
      <SignInNotice google={google} />
      <ExistingAccount google={google} />
      <ConfirmNumber google={google} />
    </section>
  )
}
