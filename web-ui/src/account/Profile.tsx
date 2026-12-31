import { useEffect, useState, type SubmitEvent } from 'react'
import { Link } from 'react-router'
import { replaceLocation } from '../app/reload'
import type { AuthBackend, AuthUser } from '../auth/backend'
import type { CustomerStore } from '../booking/customerStore'
import { checkName, checkPhone, detailsErrors, formatPhone } from '../booking/phone'
import type { MessageKey } from '../i18n/catalogue'
import { LanguageRow } from '../i18n/LanguagePicker'
import { useI18n } from '../i18n/useI18n'
import { Button, ErrorState, Skeleton, TextField } from '../ui'

/**
 * Prototype `#profile` (ACC-005). Her name and number live only in customers/{uid} — the booking step and
 * the owner's screens read the same document, so a change shows everywhere (C-017). Saves only
 * name, phone and guest: false (rules allow nothing else, V-1).
 */
export function Profile({ user, auth, store }: { user: AuthUser; auth: AuthBackend; store: CustomerStore }) {
  const { t, lang } = useI18n()
  const [loaded, setLoaded] = useState(false)
  const [loadFailed, setLoadFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [shownName, setShownName] = useState('')
  // what she last submitted; its messages are worked out in the current language (LNG-002)
  const [submitted, setSubmitted] = useState<{ name: string; phone: string } | null>(null)
  const errors = detailsErrors(submitted, lang)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<MessageKey | null>(null)
  const [error, setError] = useState<MessageKey | null>(null)

  useEffect(() => {
    let live = true
    store.loadDetails(user.uid).then(
      (saved) => {
        if (!live) return
        const start = saved?.name ?? user.name ?? ''
        setName(start)
        setShownName(start)
        // A number from guest details she has not confirmed is not offered as hers (C-012).
        setPhone(saved?.phone && saved.guest !== true ? formatPhone(saved.phone) : '')
        setLoaded(true)
      },
      () => {
        // Never show a form that could overwrite her saved details with stale ones.
        if (live) setLoadFailed(true)
      },
    )
    return () => {
      live = false
    }
  }, [store, user.uid, user.name, attempt])

  async function save(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault()
    const checked = checkPhone(phone, lang)
    const next = { name: checkName(name, lang), phone: checked.ok ? undefined : checked.message }
    setSubmitted({ name, phone })
    setNotice(null)
    setError(null)
    if (next.name || !checked.ok) return
    setBusy(true)
    try {
      await store.saveDetails(user.uid, { name: name.trim(), phone: checked.phone, guest: false })
      setShownName(name.trim())
      setPhone(formatPhone(checked.phone))
      setNotice('common.saved')
    } catch {
      setError('error.saveFailed')
    } finally {
      setBusy(false)
    }
  }

  async function signOut() {
    setError(null)
    try {
      await auth.signOut()
    } catch {
      setError('profile.signOutFailed')
      return
    }
    await auth.clearLocalData().catch(() => undefined)
    replaceLocation('/me')
  }

  if (loadFailed)
    return (
      <ErrorState
        title={t('profile.loadFailed')}
        message={t('common.retryHint')}
        onRetry={() => {
          setLoadFailed(false)
          setAttempt((n) => n + 1)
        }}
      />
    )
  if (!loaded) return <Skeleton />
  const initial = (shownName || user.email || '?').trim().charAt(0).toUpperCase()
  return (
    <section className="flex flex-col gap-4">
      <h1 className="font-heading text-heading">{t('profile.title')}</h1>
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="inline-flex min-h-tap min-w-tap shrink-0 items-center justify-center rounded-round bg-primary-soft font-heading text-title text-primary"
        >
          {initial}
        </span>
        <div className="min-w-0">
          <p className="font-semibold" data-testid="profile-name">
            {shownName}
          </p>
          <p className="truncate text-small text-muted">{user.email}</p>
        </div>
      </div>
      <form onSubmit={(e) => void save(e)} noValidate className="flex flex-col gap-4">
        <TextField
          label={t('profile.nameField')}
          autoComplete="name"
          maxLength={60}
          value={name}
          error={errors.name}
          onChange={(e) => {
            setName(e.target.value)
            setNotice(null)
          }}
        />
        <TextField
          label={t('profile.phoneField')}
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          value={phone}
          error={errors.phone}
          onChange={(e) => {
            setPhone(e.target.value)
            setNotice(null)
          }}
        />
        <p role="status" className={notice ? 'rounded-control bg-success-soft p-3 text-success' : 'sr-only'}>
          {notice && t(notice)}
        </p>
        {error && (
          <p role="alert" className="rounded-control bg-danger-soft p-3 text-danger">
            {t(error)}
          </p>
        )}
        <Button type="submit" block loading={busy}>
          {t('common.save')}
        </Button>
      </form>
      <Link
        to="/bookings"
        className="flex min-h-tap items-center justify-between rounded-card border border-line bg-surface px-4 font-semibold"
      >
        {t('common.myBookings')} <span aria-hidden="true">›</span>
      </Link>
      {/* LNG-001 AC-2 */}
      <LanguageRow />
      <Button variant="secondary" block onClick={() => void signOut()}>
        {t('common.signOut')}
      </Button>
    </section>
  )
}
