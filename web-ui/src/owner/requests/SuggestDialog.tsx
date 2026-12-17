import { useEffect, useState } from 'react'
import { timeLabel } from '../../booking/availability'
import { shortDate } from '../../booking/blocks'
import { Button, Dialog, Skeleton } from '../../ui'
import type { PendingRequest } from './requestStore'

/**
 * BKG-009: pick a day and a free time to suggest instead (C-045). The days and times come from `load`, which
 * leaves the request's own hold out. Mounted only while open, so each opening starts on the request's own day.
 */
export function SuggestDialog({
  request,
  load,
  busy,
  error,
  onSuggest,
  onClose,
}: {
  request: PendingRequest
  load: (date: string) => Promise<{ days: string[]; times: string[] }>
  busy: boolean
  error: string
  onSuggest: (date: string, start: string) => void
  onClose: () => void
}) {
  const [date, setDate] = useState(request.date)
  const [options, setOptions] = useState<{ date: string; days: string[]; times: string[] } | null>(null)
  const [failed, setFailed] = useState(false)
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
  }, [load, date])

  const ready = options?.date === date ? options : null
  return (
    <Dialog open title={`Suggest another time to ${request.customerName}`} onClose={onClose}>
      <div className="flex flex-col gap-4">
        <p className="text-muted">
          Asked for {shortDate(request.date)} at {timeLabel(request.start)}. She can accept or say no.
        </p>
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
          <p role="alert" className="text-danger">
            Couldn&apos;t load the free times. Check your connection.
          </p>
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
            if (chosen) onSuggest(date, chosen)
          }}
        >
          {chosen ? `Suggest ${timeLabel(chosen)}` : 'Pick a time'}
        </Button>
        <Button variant="secondary" block disabled={busy} onClick={onClose}>
          Cancel
        </Button>
      </div>
    </Dialog>
  )
}
