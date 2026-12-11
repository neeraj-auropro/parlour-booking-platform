import { useState } from 'react'
import { Button, Dialog, TextField } from '../../ui'

/** Quick reasons (C-041, market practice); "Something else" takes her own words. */
const DECLINE_REASONS = [
  'That time is no longer free',
  'The parlour is closed then',
  "That service isn't available then",
] as const
const OTHER = 'Something else'

/**
 * BKG-008: asks why she is declining, then calls `onDecline` with the reason the customer will read.
 * Mounted only while open, so each opening starts empty.
 */
export function DeclineDialog({
  customerName,
  busy,
  onDecline,
  onClose,
}: {
  customerName: string
  busy: boolean
  onDecline: (reason: string) => void
  onClose: () => void
}) {
  const [choice, setChoice] = useState<string>(DECLINE_REASONS[0])
  const [own, setOwn] = useState('')
  const [error, setError] = useState('')

  function submit() {
    const reason = choice === OTHER ? own.trim() : choice
    if (!reason) {
      setError('Write a short reason for her.')
      return
    }
    onDecline(reason.slice(0, 200))
  }

  return (
    <Dialog open title={`Decline ${customerName}'s request?`} onClose={onClose}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-muted">She will see this reason with a Book again button.</legend>
          {[...DECLINE_REASONS, OTHER].map((r) => (
            <label key={r} className="flex min-h-tap items-center gap-3">
              <input
                type="radio"
                name="reason"
                value={r}
                checked={choice === r}
                onChange={() => {
                  setChoice(r)
                  setError('')
                }}
                className="size-5 accent-primary"
              />
              {r}
            </label>
          ))}
        </fieldset>
        {choice === OTHER && (
          <TextField
            label="Reason"
            maxLength={200}
            value={own}
            error={error || undefined}
            onChange={(e) => {
              setOwn(e.target.value)
              setError('')
            }}
          />
        )}
        {choice !== OTHER && error && <p className="text-danger">{error}</p>}
        <div className="flex flex-col gap-2">
          <Button type="submit" variant="danger" block loading={busy}>
            Decline request
          </Button>
          <Button type="button" variant="secondary" block onClick={onClose}>
            Keep it
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
