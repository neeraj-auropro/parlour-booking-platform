import { useEffect, useState } from 'react'
import { Button, Dialog, Skeleton } from '../ui'
import { useI18n } from '../i18n/useI18n'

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
  const { t, fmt } = useI18n()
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
    <Dialog open title={t('status.move.title')} onClose={onClose}>
      <div className="flex flex-col gap-4">
        <p className="text-muted">{t('status.move.text')}</p>
        {options && (
          <div
            role="group"
            aria-label={t('status.move.dayLabel')}
            className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1"
          >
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
                {fmt.date(d)}
              </button>
            ))}
          </div>
        )}
        {failed ? (
          <div className="flex flex-col gap-2">
            <p role="alert" className="text-danger">
              {t('status.move.loadFailed')}
            </p>
            <Button
              variant="secondary"
              onClick={() => {
                setFailed(false)
                setAttempt((n) => n + 1)
              }}
            >
              {t('common.retry')}
            </Button>
          </div>
        ) : !ready ? (
          <Skeleton label={t('status.move.loadingLabel')} />
        ) : ready.times.length === 0 ? (
          <p className="text-muted">{t('status.move.empty')}</p>
        ) : (
          <div role="group" aria-label={t('status.move.timesLabel')} className="grid grid-cols-3 gap-2">
            {ready.times.map((time) => (
              <button
                key={time}
                type="button"
                aria-pressed={time === chosen}
                onClick={() => {
                  setChosen(time)
                }}
                className={`min-h-tap rounded-control border px-1 text-small font-semibold ${
                  time === chosen ? 'border-primary bg-primary text-primary-ink' : 'border-line bg-surface'
                }`}
              >
                {fmt.time(time)}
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
          {chosen ? t('status.move.ask', { time: fmt.time(chosen) }) : t('status.move.pick')}
        </Button>
        <Button variant="secondary" block disabled={busy} onClick={onClose}>
          {t('status.move.keep')}
        </Button>
      </div>
    </Dialog>
  )
}
