import { useContext, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { AuthBackendContext, type AuthUser } from '../auth/backend'
import { firebaseBackend } from '../auth/firebaseBackend'
import { CustomerStoreContext } from '../booking/customerStore'
import { firebaseCustomerStore } from '../booking/firebaseCustomerStore'
import { LanguageRow } from '../i18n/LanguagePicker'
import { useI18n } from '../i18n/useI18n'
import { Button, Skeleton } from '../ui'
import { ConfirmNumber, ExistingAccount, SignInNotice } from './google'
import { Profile } from './Profile'
import { useGoogleSignIn } from './useGoogleSignIn'

/**
 * Me tab (prototype `#sign-in`, ACC-004). Not signed in with Google (no session, or only a guest
 * session) → "Rebook in two taps" with Continue with Google / Continue as guest. Signed in → who she
 * is — her profile (ACC-005), after any number confirmation.
 */
export default function MePage() {
  const { t } = useI18n()
  const injectedAuth = useContext(AuthBackendContext)
  const injectedStore = useContext(CustomerStoreContext)
  const auth = useMemo(() => injectedAuth ?? firebaseBackend(), [injectedAuth])
  const store = useMemo(() => injectedStore ?? firebaseCustomerStore(), [injectedStore])
  const [user, setUser] = useState<AuthUser | null | undefined>(undefined)
  useEffect(() => auth.watch(setUser), [auth])
  const google = useGoogleSignIn(auth, store, (r) => {
    setUser(r.user)
  })

  if (user === undefined) return <Skeleton />

  // Signed in with Google (and nothing left to confirm) → her profile (ACC-005).
  if (user && !user.isAnonymous && !google.busy && !google.confirm && !google.existing)
    return (
      <>
        {(google.notice || google.error) && <SignInNotice google={google} />}
        <Profile key={user.uid} user={user} auth={auth} store={store} />
      </>
    )

  const account = user && !user.isAnonymous
  return (
    <section className="flex flex-col gap-4">
      <h1 className="font-heading text-heading">{account ? t('home.welcome') : t('signIn.title')}</h1>
      {!account && (
        <div className="flex flex-col gap-4 rounded-card border border-line bg-surface p-5 text-center shadow-card">
          <h2 className="font-heading text-title">{t('signIn.pitch.title')}</h2>
          <p className="text-muted">{t('signIn.pitch.text')}</p>
          <Button
            block
            loading={google.busy}
            onClick={() => {
              void google.start()
            }}
          >
            {t('signIn.google')}
          </Button>
          <Link
            to="/menu"
            className="min-h-tap inline-flex items-center justify-center rounded-round px-5 font-semibold text-primary"
          >
            {t('signIn.guest')}
          </Link>
        </div>
      )}
      <SignInNotice google={google} />
      <ExistingAccount google={google} />
      <ConfirmNumber google={google} />
      {/* LNG-001 AC-2: her language, signed in or not */}
      <LanguageRow />
    </section>
  )
}
