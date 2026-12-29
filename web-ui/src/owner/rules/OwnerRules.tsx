import { useContext, useEffect, useMemo, useRef, useState, type SubmitEvent } from 'react'
import { Link } from 'react-router'
import { MAX_WINDOW_DAYS } from '../../booking/slots'
import { serverGate } from '../../firebase/serverAnswer'
import { Button, ErrorState, Select, Skeleton, TextField } from '../../ui'
import { firebaseRulesStore } from './firebaseRulesStore'
import { RulesStoreContext, SLOT_STEPS, type BookingRules, type RulesData } from './rulesStore'

type Key = keyof BookingRules | 'capacity'

const plural = (n: number, one: string) => `${String(n)} ${one}${n === 1 ? '' : 's'}`

/** One card per rule: title, how it reads, the editor's label, its range and the confirmation. */
const CARDS: {
  key: Key
  title: string
  shows: (n: number) => string
  label: string
  check?: { min: number; max: number; error: string }
  done: (n: number) => string
}[] = [
  {
    key: 'windowDays',
    title: 'Book up to',
    shows: (n) => `${plural(n, 'day')} ahead`,
    label: 'Days ahead',
    // At most the 60 days customers are ever offered (audit 12, C-089).
    check: {
      min: 1,
      max: MAX_WINDOW_DAYS,
      error: `Enter a whole number of days from 1 to ${String(MAX_WINDOW_DAYS)}.`,
    },
    done: (n) => `Customers can book up to ${plural(n, 'day')} ahead.`,
  },
  {
    key: 'minNoticeHours',
    title: 'Minimum notice',
    shows: (n) => (n === 0 ? 'No notice needed' : plural(n, 'hour')),
    label: 'Hours of notice',
    check: { min: 0, max: 72, error: 'Enter a whole number of hours from 0 to 72.' },
    done: (n) =>
      n === 0 ? 'Customers can book any time from now.' : `Customers must book ${plural(n, 'hour')} ahead.`,
  },
  {
    key: 'slotStepMinutes',
    title: 'Start times every',
    shows: (n) => plural(n, 'minute'),
    label: 'Minutes between start times',
    done: (n) => `Start times every ${plural(n, 'minute')}.`,
  },
  {
    key: 'requestExpiryHours',
    title: 'Answer requests within',
    shows: (n) => `${plural(n, 'hour')}, then auto-decline`,
    label: 'Hours to answer',
    check: { min: 1, max: 72, error: 'Enter a whole number of hours from 1 to 72.' },
    done: (n) => `Requests not answered within ${plural(n, 'hour')} are declined.`,
  },
  {
    key: 'cancelCutoffHours',
    title: 'Customers can cancel until',
    shows: (n) => (n === 0 ? 'Any time before' : `${plural(n, 'hour')} before`),
    label: 'Hours before',
    check: { min: 0, max: 72, error: 'Enter a whole number of hours from 0 to 72.' },
    done: (n) =>
      n === 0
        ? 'Customers can cancel any time before their appointment.'
        : `Customers can cancel up to ${plural(n, 'hour')} before.`,
  },
  {
    key: 'capacity',
    title: 'Customers at the same time',
    shows: (n) => (n === 1 ? 'One at a time' : `Up to ${String(n)} at once`),
    label: 'Customers at once',
    check: { min: 1, max: 20, error: 'Enter a whole number from 1 to 20.' },
    done: (n) => (n === 1 ? 'One customer at a time.' : `Up to ${String(n)} customers at the same time.`),
  },
]

/**
 * Owner → Settings → Booking rules (SET-010; prototype `#owner-rules`): how far ahead and how soon customers
 * can book, how far apart start times are (SET-010), how long a request waits and how late customers can
 * cancel (SET-011), and how many customers she serves at the same time (BKG-014).
 */
export function OwnerRules() {
  const injected = useContext(RulesStoreContext)
  const store = useMemo(() => injected ?? firebaseRulesStore(), [injected])
  const [data, setData] = useState<RulesData | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  // The phone could not reach the server and has no saved rules kept: never show (or save) the defaults (audit 1).
  const [offline, setOffline] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [editing, setEditing] = useState<{ key: Key; value: string } | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [failed, setFailed] = useState('')
  // After Save/Cancel, focus returns to that rule's Change button once it is back on screen.
  const pendingFocus = useRef<Key | null>(null)

  // Rules missing from the phone's cache are not an answer: the defaults would show, and a save would send them
  // to the server on reconnect. Offline (or "online" with no internet, after a while) the error state instead;
  // saved rules kept on this phone still show (CX-013 pattern, audit 1).
  useEffect(() => {
    const gate = serverGate(() => {
      setOffline(true)
    })
    const stop = store.watch(
      (next, meta) => {
        if (!gate.shows(!next.saved, meta)) return
        setOffline(false)
        setData(next)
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
    const key = pendingFocus.current
    if (!key || editing) return
    const back = document.querySelector<HTMLElement>(`[data-change-rule="${key}"]`)
    if (!back) return
    back.focus()
    pendingFocus.current = null
  }, [editing, data])

  if (loadFailed || offline)
    return (
      <ErrorState
        title="Couldn't load the booking rules."
        message="Check your connection and try again."
        onRetry={() => {
          setLoadFailed(false)
          setOffline(false)
          setAttempt((n) => n + 1)
        }}
      />
    )
  if (!data) return <Skeleton label="Loading" />
  const { rules, services } = data
  const values: Record<Key, number> = { ...rules, capacity: data.capacity }
  const step = rules.slotStepMinutes
  const misfits = services.filter((s) => s.minutes % step !== 0)

  function save(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!editing) return
    const card = CARDS.find((c) => c.key === editing.key)
    if (!card) return
    const text = editing.value.trim()
    const n = Number(text)
    if (card.check && (!/^\d+$/.test(text) || n < card.check.min || n > card.check.max)) {
      setError(card.check.error)
      return
    }
    // Only the rule she changed is written, so another value on screen (perhaps from the phone's cache) never
    // overwrites one saved elsewhere (audit 1); sent without waiting for the server (offline-safe); only a
    // refusal is reported.
    setFailed('')
    const saving = card.key === 'capacity' ? store.saveCapacity(n) : store.save({ [card.key]: n })
    saving.catch(() => {
      setNotice('')
      setFailed(
        card.key === 'capacity'
          ? "Couldn't save how many customers at the same time. Try again."
          : "Couldn't save the booking rules. Try again.",
      )
    })
    setNotice(card.done(n))
    close(card.key)
  }

  function close(key: Key) {
    pendingFocus.current = key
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
        <h1 className="font-heading text-heading">Booking rules</h1>
      </div>
      <p role="status" className={notice ? 'rounded-control bg-success-soft p-3 text-success' : 'sr-only'}>
        {notice}
      </p>
      {failed && (
        <p role="alert" className="rounded-control bg-danger-soft p-3 text-danger">
          {failed}
        </p>
      )}
      <ul aria-label="Booking rules" className="flex flex-col gap-3">
        {CARDS.map((card) => {
          const isEditing = editing?.key === card.key
          return (
            <li key={card.key} className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4">
              <div className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <h2 className="font-semibold">{card.title}</h2>
                  {!isEditing && <p className="text-small text-muted">{card.shows(values[card.key])}</p>}
                </div>
                {!isEditing && (
                  <Button
                    variant="ghost"
                    aria-label={`Change ${card.title.toLowerCase()}`}
                    data-change-rule={card.key}
                    onClick={() => {
                      setNotice('')
                      setError('')
                      setEditing({ key: card.key, value: String(values[card.key]) })
                    }}
                  >
                    Change
                  </Button>
                )}
              </div>
              {card.key === 'slotStepMinutes' && !isEditing && misfits.length > 0 && (
                <p className="text-small font-semibold text-warning">
                  {`These don't fit ${String(step)}-minute steps: ${misfits
                    .map((s) => `${s.name} (${String(s.minutes)} min)`)
                    .join(', ')}. Change their durations in `}
                  <Link to="/owner/settings/services" className="underline">
                    Services
                  </Link>
                  .
                </p>
              )}
              {card.key === 'capacity' && (
                <p className="text-small text-muted">
                  Lowering it never cancels bookings already made; it only affects new requests.
                </p>
              )}
              {isEditing && (
                <form onSubmit={save} noValidate className="flex flex-col gap-3">
                  {card.check ? (
                    <TextField
                      label={card.label}
                      inputMode="numeric"
                      autoFocus
                      value={editing.value}
                      error={error}
                      onChange={(e) => {
                        setEditing({ ...editing, value: e.target.value })
                        setError('')
                      }}
                    />
                  ) : (
                    <Select
                      label={card.label}
                      autoFocus
                      value={editing.value}
                      options={SLOT_STEPS.map((s) => ({ value: String(s), label: plural(s, 'minute') }))}
                      hint="Service durations should be a multiple of this."
                      onChange={(e) => {
                        setEditing({ ...editing, value: e.target.value })
                      }}
                    />
                  )}
                  <div className="flex flex-wrap gap-2">
                    <Button type="submit" aria-label={`Save ${card.title.toLowerCase()}`}>
                      Save
                    </Button>
                    <Button
                      variant="ghost"
                      onClick={() => {
                        close(card.key)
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
