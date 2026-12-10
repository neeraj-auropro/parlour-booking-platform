import { useContext, useEffect, useMemo, useRef, useState, type SubmitEvent } from 'react'
import { Link } from 'react-router'
import { describeBlock, endOf, shortDate, type Block } from '../../booking/blocks'
import { Button, ErrorState, Skeleton, Switch, TextField } from '../../ui'
import { BlockStoreContext, type BookingInBlock } from './blockStore'
import { firebaseBlockStore } from './firebaseBlockStore'

const DATE = /^\d{4}-\d{2}-\d{2}$/
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/
const REASON_MAX = 60

type Draft = { from: string; to: string; wholeDay: boolean; start: string; end: string; reason: string }
type Errors = Partial<Record<'from' | 'to' | 'start' | 'end', string>>

function check(d: Draft, today: string): Errors {
  const errors: Errors = {}
  if (!DATE.test(d.from)) errors.from = 'Pick a date.'
  else if (d.from < today) errors.from = 'Pick today or a later date.'
  if (!DATE.test(d.to)) errors.to = 'Pick a date.'
  else if (DATE.test(d.from) && d.to < d.from) errors.to = 'The last day must be on or after the first.'
  else if (!d.wholeDay && d.to !== d.from) errors.to = 'A time range must be on one day.'
  if (!d.wholeDay) {
    if (!HHMM.test(d.start)) errors.start = 'Enter a time like 14:00.'
    if (!HHMM.test(d.end)) errors.end = 'Enter a time like 17:00.'
    else if (HHMM.test(d.start) && d.end <= d.start) errors.end = 'The end must be after the start.'
  }
  return errors
}

/**
 * Owner → Settings → Hours → Days off (SET-008; prototype `#owner-hours` "Block dates"). Upcoming blocks with
 * Remove, and a form for whole days or one time range. Before a block is saved, confirmed bookings inside it
 * are shown with a warning (AC-2); if they cannot be checked, nothing is saved.
 */
export function OwnerBlocks() {
  const injected = useContext(BlockStoreContext)
  const store = useMemo(() => injected ?? firebaseBlockStore(), [injected])
  const [blocks, setBlocks] = useState<Block[] | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [errors, setErrors] = useState<Errors>({})
  const [checking, setChecking] = useState(false)
  const [warning, setWarning] = useState<BookingInBlock[] | null>(null)
  const [notice, setNotice] = useState('')
  const [failed, setFailed] = useState('')
  const focusOpen = useRef(false)
  const today = store.today()

  useEffect(
    () =>
      store.watch(setBlocks, () => {
        setLoadFailed(true)
      }),
    [store, attempt],
  )

  useEffect(() => {
    if (warning) document.querySelector<HTMLElement>('[data-block-anyway]')?.focus()
  }, [warning])

  useEffect(() => {
    if (!focusOpen.current || draft) return
    const back = document.querySelector<HTMLElement>('[data-open-block]')
    if (!back) return
    back.focus()
    focusOpen.current = false
  }, [draft, blocks])

  if (loadFailed)
    return (
      <ErrorState
        title="Couldn't load the days off."
        message="Check your connection and try again."
        onRetry={() => {
          setLoadFailed(false)
          setAttempt((n) => n + 1)
        }}
      />
    )
  if (!blocks) return <Skeleton label="Loading" />

  const upcoming = blocks.filter((b) => b.to >= today)

  function toBlock(d: Draft): Omit<Block, 'id'> {
    return {
      from: d.from,
      to: d.to,
      start: d.wholeDay ? null : d.start,
      end: d.wholeDay ? null : d.end,
      reason: d.reason.trim(),
    }
  }

  function closeForm() {
    focusOpen.current = true
    setDraft(null)
    setErrors({})
    setWarning(null)
  }

  function commit(block: Omit<Block, 'id'>) {
    // Sent without waiting for the server (offline-safe); only a refusal is reported.
    setFailed('')
    store.add(block).catch(() => {
      setNotice('')
      setFailed("Couldn't save the block. Try again.")
    })
    setNotice(`Blocked ${describeBlock(block)}.`)
    closeForm()
  }

  async function save(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!draft || checking) return
    const found = check(draft, today)
    if (Object.keys(found).length) {
      setErrors(found)
      return
    }
    const block = toBlock(draft)
    setFailed('')
    setChecking(true)
    let inside: BookingInBlock[]
    try {
      inside = await store.bookingsInside(block)
    } catch {
      setFailed("Couldn't check for bookings, so nothing was blocked. Check your connection and try again.")
      return
    } finally {
      setChecking(false)
    }
    if (inside.length) setWarning(inside)
    else commit(block)
  }

  function remove(b: Block) {
    setFailed('')
    store.remove(b.id).catch(() => {
      setNotice('')
      setFailed("Couldn't remove the block. Try again.")
    })
    setNotice(`Removed ${describeBlock(b)}.`)
    focusOpen.current = true
  }

  function edit(change: Partial<Draft>, clear: (keyof Errors)[]) {
    if (!draft) return
    setDraft({ ...draft, ...change })
    // An error goes as soon as its field changes, so a fixed value never shows a stale message.
    if (clear.some((k) => errors[k]))
      setErrors((all) => ({ ...all, ...Object.fromEntries(clear.map((k) => [k, undefined])) }))
  }

  return (
    <section data-area="owner-area" className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <Link
          to="/owner/settings/hours"
          aria-label="Back to hours"
          className="min-h-tap min-w-tap inline-flex items-center justify-center rounded-round border border-line bg-surface"
        >
          <span aria-hidden="true">‹</span>
        </Link>
        <h1 className="font-heading text-heading">Days off</h1>
      </div>
      <p className="text-muted">
        Holidays, weddings or a busy afternoon. Customers see the day as closed, with your reason.
      </p>
      <p role="status" className={notice ? 'rounded-control bg-success-soft p-3 text-success' : 'sr-only'}>
        {notice}
      </p>
      {failed && (
        <p role="alert" className="rounded-control bg-danger-soft p-3 text-danger">
          {failed}
        </p>
      )}
      {upcoming.length === 0 ? (
        <p className="text-muted">No days off planned.</p>
      ) : (
        <ul aria-label="Days off" className="flex flex-col gap-3">
          {upcoming.map((b) => (
            <li key={b.id} className="flex items-center gap-3 rounded-card border border-line bg-surface p-4">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{describeBlock(b)}</p>
                <p className="text-small text-muted">Customers see: {b.reason.trim() || 'Closed'}</p>
              </div>
              <Button
                variant="ghost"
                aria-label={`Remove ${describeBlock(b)}`}
                onClick={() => {
                  remove(b)
                }}
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
      {!draft && (
        <Button
          variant="secondary"
          data-open-block=""
          onClick={() => {
            setNotice('')
            setErrors({})
            setDraft({ from: today, to: today, wholeDay: true, start: '14:00', end: '17:00', reason: '' })
          }}
        >
          Block dates
        </Button>
      )}
      {draft && (
        <form
          aria-labelledby="new-block"
          onSubmit={(e) => {
            void save(e)
          }}
          noValidate
          className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4"
        >
          <h2 id="new-block" className="font-semibold">
            Block dates
          </h2>
          <div className="flex flex-wrap gap-3">
            <TextField
              label="From"
              type="date"
              autoFocus
              min={today}
              className="min-w-0 flex-1"
              value={draft.from}
              error={errors.from}
              disabled={Boolean(warning)}
              onChange={(e) => {
                edit({ from: e.target.value }, ['from', 'to'])
              }}
            />
            <TextField
              label="To"
              type="date"
              min={draft.from || today}
              className="min-w-0 flex-1"
              value={draft.to}
              error={errors.to}
              disabled={Boolean(warning)}
              onChange={(e) => {
                edit({ to: e.target.value }, ['to'])
              }}
            />
          </div>
          <div className="flex items-center justify-between gap-3">
            <span>Whole day</span>
            <Switch
              checked={draft.wholeDay}
              label="Whole day"
              disabled={Boolean(warning)}
              onChange={(wholeDay) => {
                edit({ wholeDay }, ['to', 'start', 'end'])
              }}
            />
          </div>
          {!draft.wholeDay && (
            <div className="flex flex-wrap gap-3">
              <TextField
                label="Starts"
                type="time"
                className="min-w-0 flex-1"
                value={draft.start}
                error={errors.start}
                disabled={Boolean(warning)}
                onChange={(e) => {
                  edit({ start: e.target.value }, ['start', 'end'])
                }}
              />
              <TextField
                label="Ends"
                type="time"
                className="min-w-0 flex-1"
                value={draft.end}
                error={errors.end}
                disabled={Boolean(warning)}
                onChange={(e) => {
                  edit({ end: e.target.value }, ['end'])
                }}
              />
            </div>
          )}
          <TextField
            label="Reason customers see"
            hint={`Optional, e.g. "Diwali holiday". Empty shows "Closed". Up to ${String(REASON_MAX)} characters.`}
            maxLength={REASON_MAX}
            value={draft.reason}
            disabled={Boolean(warning)}
            onChange={(e) => {
              edit({ reason: e.target.value }, [])
            }}
          />
          {warning ? (
            <div role="alert" className="flex flex-col gap-3 rounded-control bg-warning-soft p-3">
              <p className="font-semibold">
                {warning.length === 1
                  ? '1 confirmed booking is inside this block.'
                  : `${String(warning.length)} confirmed bookings are inside this block.`}
              </p>
              <ul className="flex flex-col gap-1">
                {warning.map((bk) => (
                  <li key={bk.id}>
                    {`${bk.customerName} · ${shortDate(bk.date)}, ${bk.start}–${endOf(bk.start, bk.minutes)}`}
                    {bk.services.length ? ` · ${bk.services.join(', ')}` : ''}
                  </li>
                ))}
              </ul>
              <p>
                {warning.length === 1
                  ? 'Blocking does not cancel it. Contact the customer.'
                  : 'Blocking does not cancel them. Contact the customers.'}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  data-block-anyway=""
                  onClick={() => {
                    commit(toBlock(draft))
                  }}
                >
                  Block anyway
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => {
                    setWarning(null)
                  }}
                >
                  Go back
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button type="submit" aria-label="Save block" loading={checking}>
                Save
              </Button>
              <Button variant="ghost" onClick={closeForm}>
                Cancel
              </Button>
            </div>
          )}
        </form>
      )}
    </section>
  )
}
