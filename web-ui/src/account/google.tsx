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
  if (!google.confirm) return null
  return (
    <section
      aria-labelledby="confirm-number"
      className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4"
    >
      <p id="confirm-number" className="font-semibold">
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
