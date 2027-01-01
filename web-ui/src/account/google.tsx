import { useEffect, useRef } from 'react'
import { formatPhone } from '../booking/phone'
import { useI18n } from '../i18n/useI18n'
import { Button } from '../ui'
import type { GoogleFlow } from './useGoogleSignIn'

export function SignInNotice({ google }: { google: GoogleFlow }) {
  const { t } = useI18n()
  return (
    <>
      <p role="status" className={google.notice ? 'rounded-control bg-info-soft p-3 text-info' : 'sr-only'}>
        {google.notice && t(google.notice.key, google.notice.params)}
      </p>
      {google.error && (
        <p role="alert" className="rounded-control bg-danger-soft p-3 text-danger">
          {t(google.error.key, google.error.params)}
        </p>
      )}
    </>
  )
}

/** "Is 98765 43210 your WhatsApp number?" after a guest session was upgraded (AC-2). */
export function ConfirmNumber({
  google,
  onConfirmed,
}: {
  google: GoogleFlow
  onConfirmed?: (phone: string) => void
}) {
  const { t } = useI18n()
  const question = useRef<HTMLParagraphElement>(null)
  const shown = google.confirm !== null
  // Move focus to the question so a screen reader reads it (it appears after the pop-up closes).
  useEffect(() => {
    if (shown) question.current?.focus()
  }, [shown])
  if (!google.confirm) return null
  return (
    <section
      aria-labelledby="confirm-number"
      className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4"
    >
      <p id="confirm-number" ref={question} tabIndex={-1} className="font-semibold">
        {t('signIn.confirmNumber.question', { phone: formatPhone(google.confirm.phone) })}
      </p>
      <p className="text-small text-muted">{t('signIn.confirmNumber.text')}</p>
      <Button
        block
        loading={google.busy}
        onClick={() => {
          void google.answer(true).then((p) => {
            if (p) onConfirmed?.(p)
          })
        }}
      >
        {t('signIn.confirmNumber.yes')}
      </Button>
      <Button variant="ghost" block onClick={() => void google.answer(false)}>
        {t('signIn.confirmNumber.no')}
      </Button>
    </section>
  )
}

/** Her Google account already exists: warn before leaving this phone's guest bookings (C-014). */
export function ExistingAccount({ google }: { google: GoogleFlow }) {
  const { t } = useI18n()
  const heading = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    if (google.existing) heading.current?.focus()
  }, [google.existing])
  if (!google.existing) return null
  return (
    <section
      aria-labelledby="existing-account"
      className="flex flex-col gap-3 rounded-card border border-line bg-warning-soft p-4"
    >
      <p id="existing-account" ref={heading} tabIndex={-1} className="font-semibold">
        {t('signIn.existing.title')}
      </p>
      <p className="text-small">{t('signIn.existing.text')}</p>
      <Button block loading={google.busy} onClick={() => void google.switchToExisting()}>
        {t('signIn.existing.signIn')}
      </Button>
      <Button variant="ghost" block onClick={google.stayGuest}>
        {t('signIn.existing.stayGuest')}
      </Button>
    </section>
  )
}
