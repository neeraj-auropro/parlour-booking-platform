import { useContext, useEffect, useMemo, useRef, useState, type SubmitEvent } from 'react'
import { Link } from 'react-router'
import { DAYS, type Break, type Day, type WeekHours } from '../../booking/slots'
import { serverGate } from '../../firebase/serverAnswer'
import { Button, ErrorState, Skeleton, Switch, TextField } from '../../ui'
import { firebaseHoursStore } from './firebaseHoursStore'
import { HoursStoreContext } from './hoursStore'

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/

/**
 * Owner → Settings → Hours & days off (SET-006; prototype `#owner-hours`). One card per day; Edit opens an
 * inline editor (open switch, opening and closing time). Times are the parlour's (Asia/Kolkata). The daily
 * break is SET-007; "Block dates" opens Days off (SET-008).
 */
export function OwnerHours() {
  const injected = useContext(HoursStoreContext)
  const store = useMemo(() => injected ?? firebaseHoursStore(), [injected])
  const [hours, setHours] = useState<WeekHours | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  // Offline (or no server answer in time) with nothing kept on the phone; a later answer clears it (CX-013).
  const [unreachable, setUnreachable] = useState({ hours: false, breaks: false })
  const offline = unreachable.hours || unreachable.breaks
  const [attempt, setAttempt] = useState(0)
  const [editing, setEditing] = useState<{ day: Day; isOpen: boolean; open: string; close: string } | null>(
    null,
  )
  const [errors, setErrors] = useState<{ open?: string; close?: string }>({})
  // After Save/Cancel, focus returns to that day's Edit button once it is back on screen.
  const pendingFocus = useRef<Day | null>(null)
  const [breaks, setBreaks] = useState<Break[] | null>(null)
  const [editingBreak, setEditingBreak] = useState<{ on: boolean; start: string; end: string } | null>(null)
  const [breakErrors, setBreakErrors] = useState<{ start?: string; end?: string }>({})
  const breakFocus = useRef(false)
  const [notice, setNotice] = useState('')
  const [failed, setFailed] = useState('')
  // The break has its own alert, so saving one editor never wipes the other's unread refusal.
  const [breakFailed, setBreakFailed] = useState('')

  // A settings document missing from the phone's cache reads as closed every day, with no breaks: not an answer.
  // She would otherwise edit from (and save over) a week that isn't hers (CX-013).
  useEffect(() => {
    const gate = serverGate(() => {
      setUnreachable((u) => ({ ...u, hours: true }))
    })
    const stop = store.watch(
      (next, meta) => {
        if (
          !gate.shows(
            Object.values(next).every((day) => !day),
            meta,
          )
        )
          return
        setUnreachable((u) => ({ ...u, hours: false }))
        setHours(next)
      },
      () => {
        setLoadFailed(true)
      },
    )
    return () => {
      gate.stop()
      stop()
    }
  }, [store, attempt])

  useEffect(() => {
    const gate = serverGate(() => {
      setUnreachable((u) => ({ ...u, breaks: true }))
    })
    const stop = store.watchBreaks(
      (next, meta) => {
        if (!gate.shows(next.length === 0, meta)) return
        setUnreachable((u) => ({ ...u, breaks: false }))
        setBreaks(next)
      },
      () => {
        setLoadFailed(true)
      },
    )
    return () => {
      gate.stop()
      stop()
    }
  }, [store, attempt])

  useEffect(() => {
    if (!breakFocus.current || editingBreak) return
    const back = document.querySelector<HTMLElement>('[data-edit-break]')
    if (!back) return
    back.focus()
    breakFocus.current = false
  }, [editingBreak, breaks])

  useEffect(() => {
    const day = pendingFocus.current
    if (!day || editing) return
    const back = document.querySelector<HTMLElement>(`[data-edit-day="${day}"]`)
    if (!back) return
    back.focus()
    pendingFocus.current = null
  }, [editing, hours])

  if (loadFailed || offline)
    return (
      <ErrorState
        title="Couldn't load the hours."
        message="Check your connection and try again."
        onRetry={() => {
          setLoadFailed(false)
          setUnreachable({ hours: false, breaks: false })
          setAttempt((n) => n + 1)
        }}
      />
    )
  if (!hours || !breaks) return <Skeleton label="Loading" />

  function save(e: SubmitEvent<HTMLFormElement>, name: string) {
    e.preventDefault()
    if (!editing) return
    const value = editing.isOpen ? { open: editing.open, close: editing.close } : null
    if (value) {
      const found = {
        open: HHMM.test(value.open) ? undefined : 'Enter a time like 10:00.',
        close: !HHMM.test(value.close)
          ? 'Enter a time like 20:00.'
          : HHMM.test(value.open) && value.close <= value.open
            ? 'Closing time must be after opening time.'
            : undefined,
      }
      if (found.open || found.close) {
        setErrors(found)
        return
      }
    }
    if (!hours) return
    // The whole week is written (repairs missing or broken saved hours); sent without waiting for the
    // server (offline-safe); only a refusal is reported.
    setFailed('')
    store.saveWeek({ ...hours, [editing.day]: value }).catch(() => {
      setNotice('')
      setFailed(`Couldn't save ${name}. Try again.`)
    })
    setNotice(`${name}: ${value ? `${value.open}–${value.close}` : 'closed'}.`)
    close(editing.day)
  }

  function saveBreak(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!editingBreak) return
    const { on, start, end } = editingBreak
    if (on) {
      const found = {
        start: HHMM.test(start) ? undefined : 'Enter a time like 14:00.',
        end: !HHMM.test(end)
          ? 'Enter a time like 15:00.'
          : HHMM.test(start) && end <= start
            ? 'The break must end after it starts.'
            : undefined,
      }
      if (found.start || found.end) {
        setBreakErrors(found)
        return
      }
    }
    const next = on ? [{ start, end }] : []
    // Sent without waiting for the server (offline-safe); only a refusal is reported.
    setBreakFailed('')
    store.saveBreaks(next).catch(() => {
      setNotice('')
      setBreakFailed("Couldn't save the break. Try again.")
    })
    setNotice(on ? `Break: ${start}–${end}.` : 'No break.')
    closeBreak()
  }

  function closeBreak() {
    breakFocus.current = true
    setEditingBreak(null)
    setBreakErrors({})
  }

  function close(day: Day) {
    pendingFocus.current = day
    setEditing(null)
    setErrors({})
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
      {breakFailed && (
        <p role="alert" className="rounded-control bg-danger-soft p-3 text-danger">
          {breakFailed}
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
                      data-edit-day={key}
                      onClick={() => {
                        setErrors({})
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
                      autoFocus
                      onChange={(isOpen) => {
                        setEditing({ ...editing, isOpen })
                        setErrors({})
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
                        error={errors.open}
                        onChange={(e) => {
                          setEditing({ ...editing, open: e.target.value })
                        }}
                      />
                      <TextField
                        label="Closes"
                        type="time"
                        className="min-w-0 flex-1"
                        value={editing.close}
                        error={errors.close}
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
                        close(key)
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
      <section
        aria-labelledby="daily-break"
        className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4"
      >
        <div className="flex items-center gap-3">
          <h2 id="daily-break" className="min-w-0 flex-1 font-semibold">
            Daily break
          </h2>
          {!editingBreak && (
            <>
              <span className={breaks.length ? '' : 'text-muted'}>
                {breaks.length ? breaks.map((b) => `${b.start}–${b.end}`).join(', ') : 'No break'}
              </span>
              <Button
                variant="ghost"
                aria-label="Edit break"
                data-edit-break=""
                onClick={() => {
                  setBreakErrors({})
                  setNotice('')
                  setEditingBreak({
                    on: breaks.length > 0,
                    start: breaks[0]?.start ?? '14:00',
                    end: breaks[0]?.end ?? '15:00',
                  })
                }}
              >
                Edit
              </Button>
            </>
          )}
        </div>
        {!editingBreak && <p className="text-muted">The same every open day. No bookings overlap it.</p>}
        {editingBreak && (
          <form onSubmit={saveBreak} noValidate className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
              <span>Take a daily break</span>
              <Switch
                checked={editingBreak.on}
                label="Daily break"
                autoFocus
                onChange={(on) => {
                  setEditingBreak({ ...editingBreak, on })
                  setBreakErrors({})
                }}
              />
            </div>
            {editingBreak.on && (
              <div className="flex flex-wrap gap-3">
                <TextField
                  label="Starts"
                  type="time"
                  className="min-w-0 flex-1"
                  value={editingBreak.start}
                  error={breakErrors.start}
                  onChange={(e) => {
                    setEditingBreak({ ...editingBreak, start: e.target.value })
                  }}
                />
                <TextField
                  label="Ends"
                  type="time"
                  className="min-w-0 flex-1"
                  value={editingBreak.end}
                  error={breakErrors.end}
                  onChange={(e) => {
                    setEditingBreak({ ...editingBreak, end: e.target.value })
                  }}
                />
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <Button type="submit" aria-label="Save break">
                Save
              </Button>
              <Button variant="ghost" onClick={closeBreak}>
                Cancel
              </Button>
            </div>
          </form>
        )}
      </section>
      <Link
        to="/owner/settings/days-off"
        className="flex min-h-tap items-center justify-center rounded-round border border-line bg-surface px-5 font-semibold"
      >
        Block dates (holiday, wedding season)
      </Link>
    </section>
  )
}
