import { useEffect, useState } from 'react'
import { Button, Dialog, Skeleton } from '../ui'
import { timeLabel } from './availability'
import { shortDate } from './blocks'

/**
 * BKG-013: pick a new day and free time for a confirmed booking (C-046). The days and times come from `load`,
 * which leaves the booking's own time out. Mounted only while open, so each opening starts on its own day.
 */
export function RescheduleDialog({
  date: initial,
  load,
  busy,
  error,
  onAsk,
  onClose,
}: {
  date: string
  load: (date: string) => Promise<{ days: string[]; times: string[] }>
  busy: boolean
  error: string
  onAsk: (date: string, start: string) => void
  onClose: () => void
}) {
  const [date, setDate] = useState(initial)
  const [options, setOptions] = useState<{ date: string; days: string[]; times: string[] } | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [chosen, setChosen] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    load(date).then(
      (o) => {
        if (live) setOptions({ date, ...o })
      },
      () => {
        if (live) setFailed(true)
      },
    )
    return () => {
      live = false
    }
  }, [load, date, attempt])

  const ready = options?.date === date ? options : null
  return (
    <Dialog open title="Choose a new time" onClose={onClose}>
      <div className="flex flex-col gap-4">
        <p className="text-muted">Your booking stays as it is until the parlour agrees to the new time.</p>
        {options && (
          <div role="group" aria-label="Day" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
            {options.days.map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={d === date}
                onClick={() => {
                  setDate(d)
                  setChosen(null)
                }}
                className={`min-h-tap shrink-0 rounded-control border px-3 text-small font-semibold ${
                  d === date ? 'border-primary bg-primary text-primary-ink' : 'border-line bg-surface'
                }`}
              >
                {shortDate(d)}
              </button>
            ))}
          </div>
        )}
        {failed ? (
          <div className="flex flex-col gap-2">
            <p role="alert" className="text-danger">
              Couldn&apos;t load the free times. Check your connection.
            </p>
            <Button
              variant="secondary"
              onClick={() => {
                setFailed(false)
                setAttempt((n) => n + 1)
              }}
            >
              Try again
            </Button>
          </div>
        ) : !ready ? (
          <Skeleton label="Loading free times" />
        ) : ready.times.length === 0 ? (
          <p className="text-muted">No free times that fit on this day.</p>
        ) : (
          <div role="group" aria-label="Free times" className="grid grid-cols-3 gap-2">
            {ready.times.map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={t === chosen}
                onClick={() => {
                  setChosen(t)
                }}
                className={`min-h-tap rounded-control border px-1 text-small font-semibold ${
                  t === chosen ? 'border-primary bg-primary text-primary-ink' : 'border-line bg-surface'
                }`}
              >
                {timeLabel(t)}
              </button>
            ))}
          </div>
        )}
        {error && (
          <p role="alert" className="rounded-control bg-danger-soft p-3 text-danger">
            {error}
          </p>
        )}
        <Button
          block
          loading={busy}
          disabled={!chosen}
          onClick={() => {
            if (chosen) onAsk(date, chosen)
          }}
        >
          {chosen ? `Ask for ${timeLabel(chosen)}` : 'Pick a time'}
        </Button>
        <Button variant="secondary" block disabled={busy} onClick={onClose}>
          Keep my time
        </Button>
      </div>
    </Dialog>
  )
}
