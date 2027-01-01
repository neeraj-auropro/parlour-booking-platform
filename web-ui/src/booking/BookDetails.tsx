import { useContext, useEffect, useMemo, useState, type SubmitEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { AuthBackendContext, type AuthUser } from '../auth/backend'
import { firebaseBackend } from '../auth/firebaseBackend'
import { ConfirmNumber, ExistingAccount, SignInNotice } from '../account/google'
import { useGoogleSignIn } from '../account/useGoogleSignIn'
import { useI18n } from '../i18n/useI18n'
import { Button, TextField } from '../ui'
import { CustomerStoreContext } from './customerStore'
import { firebaseCustomerStore } from './firebaseCustomerStore'
import { checkName, checkPhone, detailsErrors, formatPhone } from './phone'

/**
 * Prototype `#book-details` (ACC-003): a visitor books with just a name and a mobile number. On
 * continue she is signed in anonymously (D-008) — or her current session is reused — and her details
 * are saved to customers/{uid}. "Or sign in with Google" (ACC-004) opens the pop-up in place, so
 * closing it leaves this step and everything she entered as it was (V-1).
 */
export default function BookDetails() {
  const { t, lang } = useI18n()
  const injectedAuth = useContext(AuthBackendContext)
  const injectedStore = useContext(CustomerStoreContext)
  const auth = useMemo(() => injectedAuth ?? firebaseBackend(), [injectedAuth])
  const store = useMemo(() => injectedStore ?? firebaseCustomerStore(), [injectedStore])
  const navigate = useNavigate()

  // undefined until the saved session has been restored (so a fast tap cannot replace it)
  const [user, setUser] = useState<AuthUser | null | undefined>(undefined)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [note, setNote] = useState('')
  // what she last submitted; its messages are worked out in the current language (LNG-002)
  const [submitted, setSubmitted] = useState<{ name: string; phone: string } | null>(null)
  const errors = detailsErrors(submitted, lang)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => auth.watch(setUser), [auth])
  // A signed-in customer starts from her saved details — the same customers/{uid} the profile edits
  // (ACC-005 AC-1). Only empty fields are filled.
  const accountUid = user && !user.isAnonymous ? user.uid : null
  useEffect(() => {
    if (!accountUid) return
    let live = true
    void store
      .loadDetails(accountUid)
      .catch(() => null)
      .then((saved) => {
        if (!live || !saved) return
        if (saved.name) setName((typed) => typed || (saved.name ?? ''))
        // Not a guest number she has not confirmed (C-012).
        if (saved.phone && saved.guest !== true) setPhone((typed) => typed || formatPhone(saved.phone ?? ''))
      })
    return () => {
      live = false
    }
  }, [store, accountUid])
  // Linking keeps the same user, so the auth listener does not fire: use the result directly. The
  // name is filled only if the field is still empty when she comes back from the pop-up.
  const google = useGoogleSignIn(auth, store, (result) => {
    setUser(result.user)
    const googleName = result.displayName
    if (googleName) setName((typed) => (typed.trim() ? typed : googleName.slice(0, 60)))
  })

  async function submit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault()
    const checked = checkPhone(phone, lang)
    const next = {
      name: checkName(name, lang),
      phone: checked.ok ? undefined : checked.message,
    }
    setSubmitted({ name, phone })
    if (next.name || !checked.ok) return
    setBusy(true)
    setFailed(false)
    try {
      // Reuse the current session (anonymous guest or a real account) — never replace a real account
      // with an anonymous one. The guest flag reflects how she is signed in (rules enforce it).
      const who = user ?? (await auth.signInGuest())
      await store.saveDetails(who.uid, {
        name: name.trim(),
        phone: checked.phone,
        guest: who.isAnonymous === true,
      })
      void navigate('/book/confirm', { state: { note: note.trim() } })
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={(e) => void submit(e)} noValidate className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <Link
          to="/book/slots"
          aria-label={t('details.backLabel')}
          className="min-h-tap min-w-tap inline-flex items-center justify-center rounded-round border border-line bg-surface"
        >
          <span aria-hidden="true">‹</span>
        </Link>
        <h1 className="font-heading text-heading">{t('details.title')}</h1>
      </div>
      <p className="text-muted">{t('details.intro')}</p>
      <TextField
        label={t('details.name.field')}
        autoComplete="name"
        maxLength={60}
        value={name}
        error={errors.name}
        onChange={(e) => {
          setName(e.target.value)
        }}
      />
      <TextField
        label={t('details.phone.field')}
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        value={phone}
        error={errors.phone}
        onChange={(e) => {
          setPhone(e.target.value)
        }}
      />
      <TextField
        label={t('details.note.field')}
        placeholder={t('details.note.placeholder')}
        value={note}
        onChange={(e) => {
          setNote(e.target.value)
        }}
      />
      {failed && (
        <p role="alert" className="rounded-control bg-danger-soft p-3 text-danger">
          {t('details.saveFailed')}
        </p>
      )}
      <SignInNotice google={google} />
      <ExistingAccount google={google} />
      <ConfirmNumber
        google={google}
        onConfirmed={(confirmed) => {
          if (!phone.trim()) setPhone(confirmed)
        }}
      />
      {!user || user.isAnonymous ? (
        <Button variant="secondary" block loading={google.busy} onClick={() => void google.start()}>
          {t('details.googleSignIn')}
        </Button>
      ) : null}
      <Button type="submit" loading={busy || user === undefined} block>
        {t('details.submit')}
      </Button>
    </form>
  )
}
