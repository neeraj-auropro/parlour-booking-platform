import { useEffect, useRef } from 'react'
import { formatPhone } from '../booking/phone'
import { Button } from '../ui'
import type { GoogleFlow } from './useGoogleSignIn'

export function SignInNotice({ google }: { google: GoogleFlow }) {
  return (
    <>
      <p role="status" className={google.notice ? 'rounded-control bg-info-soft p-3 text-info' : 'sr-only'}>
        {google.notice}
      </p>
      {google.error && (
        <p role="alert" className="rounded-control bg-danger-soft p-3 text-danger">
          {google.error}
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
        Is {formatPhone(google.confirm.phone)} your WhatsApp number?
      </p>
      <p className="text-small text-muted">Your bookings from this phone stay with your account.</p>
      <Button
        block
        loading={google.busy}
        onClick={() => {
          void google.answer(true).then((p) => {
            if (p) onConfirmed?.(p)
          })
        }}
      >
        Yes, it’s mine
      </Button>
      <Button variant="ghost" block onClick={() => void google.answer(false)}>
        Not my number
      </Button>
    </section>
  )
}

/** Her Google account already exists: warn before leaving this phone's guest bookings (C-014). */
export function ExistingAccount({ google }: { google: GoogleFlow }) {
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
        This Google account is already set up.
      </p>
      <p className="text-small">
        Bookings you made as a guest on this phone won’t show in it — the parlour still has them.
      </p>
      <Button block loading={google.busy} onClick={() => void google.switchToExisting()}>
        Sign in anyway
      </Button>
      <Button variant="ghost" block onClick={google.stayGuest}>
        Stay as guest
      </Button>
    </section>
  )
}
