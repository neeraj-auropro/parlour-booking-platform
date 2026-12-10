import { useContext, useEffect, useMemo, useState, type SubmitEvent } from 'react'
import { Link } from 'react-router'
import { DAYS, type Day, type WeekHours } from '../../booking/slots'
import { Button, ErrorState, Skeleton, Switch, TextField } from '../../ui'
import { firebaseHoursStore } from './firebaseHoursStore'
import { HoursStoreContext } from './hoursStore'

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/

/**
 * Owner → Settings → Hours & days off (SET-006; prototype `#owner-hours`). One card per day; Edit opens an
 * inline editor (open switch, opening and closing time). Times are the parlour's (Asia/Kolkata).
 */
export function OwnerHours() {
  const injected = useContext(HoursStoreContext)
  const store = useMemo(() => injected ?? firebaseHoursStore(), [injected])
  const [hours, setHours] = useState<WeekHours | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [editing, setEditing] = useState<{ day: Day; isOpen: boolean; open: string; close: string } | null>(
    null,
  )
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [failed, setFailed] = useState('')

  useEffect(
    () =>
      store.watch(setHours, () => {
        setLoadFailed(true)
      }),
    [store, attempt],
  )

  if (loadFailed)
    return (
      <ErrorState
        title="Couldn't load the hours."
        message="Check your connection and try again."
        onRetry={() => {
          setLoadFailed(false)
          setAttempt((n) => n + 1)
        }}
      />
    )
  if (!hours) return <Skeleton label="Loading" />

  function save(e: SubmitEvent<HTMLFormElement>, name: string) {
    e.preventDefault()
    if (!editing) return
    const value = editing.isOpen ? { open: editing.open, close: editing.close } : null
    if (value) {
      if (!HHMM.test(value.open) || !HHMM.test(value.close)) {
        setError('Enter times like 10:00.')
        return
      }
      if (value.close <= value.open) {
        setError('Closing time must be after opening time.')
        return
      }
    }
    // Sent without waiting for the server (offline-safe); only a refusal is reported.
    setFailed('')
    store.setDay(editing.day, value).catch(() => {
      setNotice('')
      setFailed(`Couldn't save ${name}. Try again.`)
    })
    setNotice(`${name}: ${value ? `${value.open}–${value.close}` : 'closed'}.`)
    setEditing(null)
    setError('')
  }

  return (
    <section data-area="owner-area" className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <Link
          to="/owner/settings"
          aria-label="Back to settings"
          className="min-h-tap min-w-tap inline-flex items-center justify-center rounded-round border border-line bg-surface"
        >
          <span aria-hidden="true">‹</span>
        </Link>
        <h1 className="font-heading text-heading">Hours &amp; days off</h1>
      </div>
      <p className="text-muted">Times are the parlour&apos;s local time (India).</p>
      <p role="status" className={notice ? 'rounded-control bg-success-soft p-3 text-success' : 'sr-only'}>
        {notice}
      </p>
      {failed && (
        <p role="alert" className="rounded-control bg-danger-soft p-3 text-danger">
          {failed}
        </p>
      )}
      <ul aria-label="Week" className="flex flex-col gap-3">
        {DAYS.map(({ key, name }) => {
          const day = hours[key]
          const isEditing = editing?.day === key
          return (
            <li key={key} className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4">
              <div className="flex items-center gap-3">
                <h2 className="min-w-0 flex-1 font-semibold">{name}</h2>
                {!isEditing && (
                  <>
                    <span className={day ? '' : 'text-muted'}>
                      {day ? `${day.open}–${day.close}` : 'Closed'}
                    </span>
                    <Button
                      variant="ghost"
                      aria-label={`Edit ${name}`}
                      onClick={() => {
                        setError('')
                        setNotice('')
                        setEditing({
                          day: key,
                          isOpen: day !== null,
                          open: day?.open ?? '10:00',
                          close: day?.close ?? '20:00',
                        })
                      }}
                    >
                      Edit
                    </Button>
                  </>
                )}
              </div>
              {isEditing && (
                <form
                  onSubmit={(e) => {
                    save(e, name)
                  }}
                  noValidate
                  className="flex flex-col gap-3"
                >
                  <div className="flex items-center justify-between gap-3">
                    <span>Open on {name}</span>
                    <Switch
                      checked={editing.isOpen}
                      label={`Open on ${name}`}
                      onChange={(isOpen) => {
                        setEditing({ ...editing, isOpen })
                        setError('')
                      }}
                    />
                  </div>
                  {editing.isOpen && (
                    <div className="flex flex-wrap gap-3">
                      <TextField
                        label="Opens"
                        type="time"
                        className="min-w-0 flex-1"
                        value={editing.open}
                        onChange={(e) => {
                          setEditing({ ...editing, open: e.target.value })
                        }}
                      />
                      <TextField
                        label="Closes"
                        type="time"
                        className="min-w-0 flex-1"
                        value={editing.close}
                        error={error}
                        onChange={(e) => {
                          setEditing({ ...editing, close: e.target.value })
                        }}
                      />
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <Button type="submit" aria-label={`Save ${name}`}>
                      Save
                    </Button>
                    <Button
                      variant="ghost"
                      onClick={() => {
                        setEditing(null)
                        setError('')
                      }}
                    >
                      Cancel
                    </Button>
                  </div>
                </form>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
