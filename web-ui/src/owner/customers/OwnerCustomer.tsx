import { useContext, useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import { formatPhone } from '../../booking/phone'
import { parlourDate } from '../../booking/slots'
import { Button, ErrorState, Skeleton } from '../../ui'
import { FIELD_CONTROL } from '../../ui/TextField'
import { CustomerRecordStoreContext, type CustomerRecord } from './customerRecordStore'
import { firebaseCustomerRecordStore } from './firebaseCustomerRecordStore'
import { countsLine, historyCounts, historyLine, historyRows } from './history'

export const MAX_NOTE = 1000

/** Back goes where she came from: the booking page ("Customer history") or, otherwise, the list. */
function BackLink() {
  const from: unknown = (useLocation().state as { from?: unknown } | null)?.from
  const toBooking = typeof from === 'string' && from.startsWith('/owner/booking/')
  return (
    <Link
      to={toBooking ? from : '/owner/customers'}
      aria-label={toBooking ? 'Back to booking' : 'Back to Customers'}
      className="min-h-tap min-w-tap inline-flex shrink-0 items-center justify-center rounded-round border border-line bg-surface"
    >
      <span aria-hidden="true">‹</span>
    </Link>
  )
}

/**
 * Prototype `#owner-customer` (ADM-004): who she is, every visit and no-show, and the owner's private note, which
 * only the owner can read (customerNotes/{uid}, C-090).
 */
export function OwnerCustomer() {
  const { uid = '' } = useParams()
  // A fresh screen per customer: nothing of the previous customer (record, note, status) carries over.
  return <CustomerRecordScreen key={uid} uid={uid} />
}

function CustomerRecordScreen({ uid }: { uid: string }) {
  const back = <BackLink />
  const injected = useContext(CustomerRecordStoreContext)
  const store = useMemo(() => injected ?? firebaseCustomerRecordStore(), [injected])
  // undefined while loading; null when there is no such customer.
  const [record, setRecord] = useState<CustomerRecord | null | undefined>(undefined)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState<'idle' | 'saved' | 'failed'>('idle')

  useEffect(() => {
    let live = true
    store.load(uid).then(
      (r) => {
        if (!live) return
        setRecord(r)
        setNote(r?.note ?? '')
      },
      () => {
        if (live) setFailed(true)
      },
    )
    return () => {
      live = false
    }
  }, [store, uid, attempt])

  async function save() {
    setSaving(true)
    setSaved('idle')
    try {
      // Only spaces is no note: empty text clears it (C-090).
      const text = note.trim()
      await store.saveNote(uid, text)
      setNote(text)
      setSaved('saved')
    } catch {
      setSaved('failed')
    } finally {
      setSaving(false)
    }
  }

  if (failed)
    return (
      <div data-area="owner-area" className="flex flex-col gap-4">
        <div className="flex items-center gap-3">
          {back}
          <h1 className="font-heading text-display">Customer</h1>
        </div>
        <ErrorState
          title="Couldn't load this customer."
          message="Try again in a moment."
          onRetry={() => {
            setFailed(false)
            setAttempt((n) => n + 1)
          }}
        />
      </div>
    )
  if (record === undefined)
    return (
      <div data-area="owner-area" className="flex flex-col gap-4">
        <div className="flex items-center gap-3">
          {back}
          <h1 className="font-heading text-display">Customer</h1>
        </div>
        <Skeleton lines={4} label="Loading customer" />
      </div>
    )
  if (record === null)
    return (
      <div data-area="owner-area" className="flex flex-col gap-4">
        <div className="flex items-center gap-3">
          {back}
          <h1 className="font-heading text-display">Customer not found</h1>
        </div>
      </div>
    )

  const { customer } = record
  const rows = historyRows(record.bookings)
  const today = parlourDate(store.now())

  return (
    <div data-area="owner-area" className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        {back}
        <span
          aria-hidden="true"
          className="flex size-tap shrink-0 items-center justify-center rounded-round bg-primary-soft font-semibold text-primary"
        >
          {customer.name.trim().charAt(0).toUpperCase() || '?'}
        </span>
        <div className="min-w-0">
          <h1 className="truncate font-heading text-display">{customer.name}</h1>
          <p className="text-small text-muted">
            {/* Each part stays whole: a narrow phone may wrap between parts, never inside "1 no-show". */}
            {[customer.phone && formatPhone(customer.phone), countsLine(historyCounts(rows))]
              .filter(Boolean)
              .join(' · ')
              .split(' · ')
              .map((part, i) => (
                <span key={part}>
                  {i > 0 && ' · '}
                  <span className="whitespace-nowrap">{part}</span>
                </span>
              ))}
          </p>
        </div>
      </div>

      <section aria-labelledby="history-heading" className="rounded-card border border-line bg-surface p-4">
        <h2 id="history-heading" className="text-small font-semibold uppercase tracking-wide text-muted">
          History
        </h2>
        {rows.length === 0 ? (
          <p className="pt-2 text-muted">No visits yet</p>
        ) : (
          <ul aria-label="History" className="flex flex-col wide:grid wide:grid-cols-2 wide:gap-x-6">
            {rows.map((r) => (
              <li key={r.id} className="border-b border-line py-2 text-small last:border-b-0">
                {historyLine(r, today)}
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="flex flex-col gap-1">
        <label htmlFor="customer-note" className="text-small font-semibold">
          Private note
        </label>
        <textarea
          id="customer-note"
          rows={3}
          maxLength={MAX_NOTE}
          aria-describedby="customer-note-hint"
          placeholder="Preferences, allergies, anything to remember"
          className={`${FIELD_CONTROL} border-line py-2`}
          value={note}
          // Held while saving: text typed during a slow save would be replaced by the saved text, unsaved.
          readOnly={saving}
          onChange={(e) => {
            setNote(e.target.value)
            setSaved('idle')
          }}
        />
        <span id="customer-note-hint" className="text-small text-muted">
          Only you can see this note.
        </span>
      </div>
      <Button variant="secondary" loading={saving} onClick={() => void save()}>
        Save note
      </Button>
      {/* Always in the page, so screen readers announce the change to "Note saved.". */}
      <p
        role="status"
        className={saved === 'saved' ? 'rounded-control bg-success-soft p-3 text-success' : ''}
      >
        {saved === 'saved' ? 'Note saved.' : ''}
      </p>
      {saved === 'failed' && (
        <p role="alert" className="rounded-control bg-danger-soft p-3 text-danger">
          Couldn&apos;t save the note. Try again.
        </p>
      )}
    </div>
  )
}
