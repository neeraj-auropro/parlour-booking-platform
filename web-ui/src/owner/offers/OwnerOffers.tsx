import { useContext, useEffect, useMemo, useRef, useState, type SubmitEvent } from 'react'
import { Link } from 'react-router'
import { shortDate } from '../../booking/blocks'
import { parlourDate } from '../../booking/slots'
import {
  activeOffers,
  checkOffer,
  EMPTY_OFFER,
  endsInLabel,
  lastDayEnd,
  lastDayOf,
  type Offer,
  type OfferField,
} from '../../home/offers'
import { useOfferClock } from '../../home/useOfferClock'
import { serverGate } from '../../firebase/serverAnswer'
import { Button, Dialog, EmptyState, ErrorState, Skeleton, TextField } from '../../ui'
import { firebaseOfferStore } from './firebaseOfferStore'
import { OfferStoreContext } from './offerStore'

const systemNow = () => new Date()
/** How many ended offers stay listed, most recent first (C-074). */
const ENDED_SHOWN = 5

/**
 * Owner → Settings → Offers (CX-004 V-1; C-074). Offers running now, with Edit and End now, and the most recently
 * ended ones. "Add an offer" opens a form below the list: what the offer is and its last day. Home shows each
 * running offer with a countdown (AC-1).
 */
export function OwnerOffers() {
  const injected = useContext(OfferStoreContext)
  const store = useMemo(() => injected ?? firebaseOfferStore(), [injected])
  const now = store.now ?? systemNow
  const [offers, setOffers] = useState<Offer[] | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  // The phone could not reach the server, with nothing kept on it; a later answer clears it (CX-013, audit 4).
  const [offline, setOffline] = useState(false)
  const [attempt, setAttempt] = useState(0)
  // null = no form; 'new' = adding; otherwise the id of the offer being edited
  const [editing, setEditing] = useState<string | null>(null)
  const [form, setForm] = useState(EMPTY_OFFER)
  const [errors, setErrors] = useState<Partial<Record<OfferField, string>>>({})
  const [notice, setNotice] = useState('')
  const [failed, setFailed] = useState('')
  const [ending, setEnding] = useState<Offer | null>(null)
  const formRef = useRef<HTMLFormElement>(null)
  const addButton = useRef<HTMLDivElement>(null)
  const [focusError, setFocusError] = useState(0)
  const [returnFocus, setReturnFocus] = useState(0)
  const at = useOfferClock(now, offers)

  // No offers from the phone's cache is not an answer: never "No offers yet" before the server says so; offline (or
  // "online" with no internet, after a while) the error state instead (CX-013, audit 4).
  useEffect(() => {
    const gate = serverGate(() => {
      setOffline(true)
    })
    const stop = store.watch(
      (list, meta) => {
        if (!gate.shows(!list.length, meta)) return
        setOffline(false)
        setOffers(list)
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

  // After saving or cancelling, focus goes back to Add an offer.
  useEffect(() => {
    if (returnFocus) addButton.current?.querySelector('button')?.focus()
  }, [returnFocus])

  // After a failed check, take her to the first field with a problem.
  useEffect(() => {
    if (focusError) formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
  }, [focusError])

  if (loadFailed || offline)
    return (
      <ErrorState
        title="Couldn't load offers."
        message="Check your connection and try again."
        onRetry={() => {
          setLoadFailed(false)
          setOffline(false)
          setAttempt((n) => n + 1)
        }}
      />
    )
  if (!offers) return <Skeleton label="Loading offers" />

  const today = parlourDate(at)
  const running = activeOffers(offers, at)
  const ended = offers
    .filter((o) => o.endsAt.getTime() <= at.getTime())
    .sort((a, b) => b.endsAt.getTime() - a.endsAt.getTime())
    .slice(0, ENDED_SHOWN)

  function open(offer: Offer | null) {
    setNotice('')
    setFailed('')
    setErrors({})
    setEditing(offer ? offer.id : 'new')
    setForm(offer ? { title: offer.title, lastDay: lastDayOf(offer.endsAt) } : EMPTY_OFFER)
  }

  function closeForm() {
    setForm(EMPTY_OFFER)
    setErrors({})
    setEditing(null)
    setReturnFocus((n) => n + 1)
  }

  function save(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault()
    const found = checkOffer(form, today)
    setErrors(found)
    setFailed('')
    if (Object.keys(found).length) {
      setFocusError((n) => n + 1)
      return
    }
    const id = editing
    const sent = { ...form }
    const offer = { title: form.title.trim(), endsAt: lastDayEnd(form.lastDay) }
    // Sent without waiting for the server: offline it is queued and the live list shows it at once. A refused
    // write reopens the form with what she typed.
    const write = id && id !== 'new' ? store.update(id, offer) : store.add(offer)
    write.catch(() => {
      setNotice('')
      setFailed("Couldn't save the offer. Check your connection and try again.")
      setEditing(id)
      setForm(sent)
    })
    setNotice(id === 'new' ? 'Offer added.' : 'Offer updated.')
    closeForm()
  }

  function endNow(offer: Offer) {
    setEnding(null)
    setFailed('')
    store.end(offer.id).catch(() => {
      setNotice('')
      setFailed(`Couldn't end “${offer.title}”. Check your connection and try again.`)
    })
    setNotice('Offer ended.')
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
        <h1 className="font-heading text-heading">Offers</h1>
      </div>
      <p role="status" className={notice ? 'rounded-control bg-success-soft p-3 text-success' : 'sr-only'}>
        {notice}
      </p>
      {failed && (
        <p role="alert" className="rounded-control bg-danger-soft p-3 text-danger">
          {failed}
        </p>
      )}

      {offers.length === 0 ? (
        <EmptyState
          title="No offers yet"
          text="An offer shows on the home page with a countdown until its last day ends."
        />
      ) : (
        <>
          <section aria-labelledby="running-title" className="flex flex-col gap-3">
            <h2 id="running-title" className="font-heading text-title">
              Running now
            </h2>
            {running.length === 0 ? (
              <p className="text-muted">No offer running right now.</p>
            ) : (
              <ul className="flex flex-col gap-3 wide:grid wide:grid-cols-2 wide:items-start">
                {running.map((o) => (
                  <li
                    key={o.id}
                    className="flex flex-col gap-2 rounded-card border border-line bg-surface p-4"
                  >
                    <p className="font-semibold">{o.title}</p>
                    <p className="text-small text-muted">
                      {`${endsInLabel(o.endsAt.getTime() - at.getTime())} · last day ${shortDate(lastDayOf(o.endsAt))}`}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="secondary"
                        aria-label={`Edit: ${o.title}`}
                        onClick={() => {
                          open(o)
                        }}
                      >
                        Edit
                      </Button>
                      <Button
                        variant="ghost"
                        aria-label={`End now: ${o.title}`}
                        onClick={() => {
                          setNotice('')
                          setEnding(o)
                        }}
                      >
                        End now
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
          {ended.length > 0 && (
            <section aria-labelledby="ended-title" className="flex flex-col gap-3">
              <h2 id="ended-title" className="font-heading text-title">
                Ended
              </h2>
              <ul className="flex flex-col gap-2 wide:grid wide:grid-cols-2 wide:items-start">
                {ended.map((o) => (
                  <li
                    key={o.id}
                    className="flex flex-col rounded-card border border-line bg-surface px-4 py-3"
                  >
                    <p>{o.title}</p>
                    <p className="text-small text-muted">{`Ended ${shortDate(lastDayOf(o.endsAt))}`}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      {editing ? (
        <form
          ref={formRef}
          onSubmit={save}
          noValidate
          aria-labelledby="offer-form-title"
          className="flex flex-col gap-4 rounded-card border border-line bg-surface p-4"
        >
          <h2 id="offer-form-title" className="font-heading text-title">
            {editing === 'new' ? 'New offer' : 'Edit offer'}
          </h2>
          <TextField
            label="Offer"
            hint="For example: 15% off facials this week"
            maxLength={61}
            autoFocus
            value={form.title}
            error={errors.title}
            onChange={(e) => {
              setForm((f) => ({ ...f, title: e.target.value }))
              setErrors((x) => ({ ...x, title: undefined }))
            }}
          />
          <TextField
            label="Last day"
            type="date"
            min={today}
            value={form.lastDay}
            error={errors.lastDay}
            onChange={(e) => {
              setForm((f) => ({ ...f, lastDay: e.target.value }))
              setErrors((x) => ({ ...x, lastDay: undefined }))
            }}
          />
          <Button type="submit" block>
            {editing === 'new' ? 'Save offer' : 'Save changes'}
          </Button>
          <Button variant="ghost" block onClick={closeForm}>
            Cancel
          </Button>
        </form>
      ) : (
        <div ref={addButton}>
          <Button
            block
            onClick={() => {
              open(null)
            }}
          >
            Add an offer
          </Button>
        </div>
      )}

      <Dialog
        open={ending !== null}
        title={ending ? `End “${ending.title}” now?` : ''}
        onClose={() => {
          setEnding(null)
        }}
      >
        <p>It disappears from the home page at once.</p>
        <Button
          variant="danger"
          block
          onClick={() => {
            if (ending) endNow(ending)
          }}
        >
          End offer
        </Button>
        <Button
          variant="ghost"
          block
          onClick={() => {
            setEnding(null)
          }}
        >
          Keep it
        </Button>
      </Dialog>
    </section>
  )
}
