import { useContext, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { timeLabel } from '../../booking/availability'
import { shortDate } from '../../booking/blocks'
import { formatMinutes } from '../../booking/packages'
import { rupees } from '../../booking/selection'
import { serverGate } from '../../firebase/serverAnswer'
import { Button, EmptyState, ErrorState, Skeleton } from '../../ui'
import { answerBy } from '../../booking/answerBy'
import { problemText } from './confirm'
import { DeclineDialog } from './DeclineDialog'
import { SuggestDialog } from './SuggestDialog'
import { firebaseRequestStore } from './firebaseRequestStore'
import {
  expiresAt,
  menuMinutes,
  rescheduleEnds,
  suggestionEnds,
  RequestStoreContext,
  type PendingRequest,
  type RequestData,
} from './requestStore'

/** "2 hr 20 min" until `at` (at least 1 min). */
function left(at: Date, now: Date): string {
  return formatMinutes(Math.max(1, Math.ceil((at.getTime() - now.getTime()) / 60_000)))
}

/** ADM-001: how long the note after an answer stays on Today. */
export const TOAST_MS = 5_000

/**
 * Prototype `#owner-requests` (BKG-006): booking requests waiting for her, oldest first, live (AC-2). A request
 * leaves when it is cancelled (its status changes) or as soon as it has expired (re-checked every 30 s, V-1).
 * Answering them comes with BKG-007/008/009.
 */
export function OwnerRequests({ embedded = false }: { embedded?: boolean } = {}) {
  const injected = useContext(RequestStoreContext)
  const store = useMemo(() => injected ?? firebaseRequestStore(), [injected])
  const [data, setData] = useState<RequestData | null>(null)
  const [failed, setFailed] = useState(false)
  // Offline (or no server answer in time) with nothing kept on the phone; a later answer clears it (CX-013).
  const [offline, setOffline] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [, setTick] = useState(0)
  // Per request: sending, or why it could not be confirmed.
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set())
  // Why it could not be confirmed, and when she was told (the card stays a minute so she can read it).
  const [refused, setRefused] = useState<Partial<Record<string, { text: string; at: number }>>>({})
  const [toast, setToast] = useState('')

  const [declining, setDeclining] = useState<PendingRequest | null>(null)
  const [suggesting, setSuggesting] = useState<PendingRequest | null>(null)
  const [suggestError, setSuggestError] = useState('')
  const loadTimes = useMemo(
    () => (r: PendingRequest) => (date: string) => store.suggestTimes(r, date),
    [store],
  )

  /** BKG-009: suggest another time; the dialog stays open with the reason if it is refused. */
  async function suggest(r: PendingRequest, date: string, start: string) {
    setBusy((b) => new Set(b).add(r.id))
    setSuggestError('')
    setToast('')
    try {
      const problem = await store.suggest(r, date, start)
      if (problem) setSuggestError(problemText(problem, r))
      else {
        setSuggesting(null)
        setToast(`Suggested to ${r.customerName}: ${shortDate(date)} · ${timeLabel(start)}`)
      }
    } catch {
      setSuggestError("Couldn't suggest. Check your connection and try again.")
    } finally {
      setBusy((b) => {
        const next = new Set(b)
        next.delete(r.id)
        return next
      })
    }
  }

  /** BKG-013: approve (move) or decline (keep) a reschedule request. */
  async function move(r: PendingRequest, approve: boolean) {
    setBusy((b) => new Set(b).add(r.id))
    setToast('')
    setRefused((m) => ({ ...m, [r.id]: undefined }))
    const to = r.reschedule ?? { date: r.date, start: r.start }
    try {
      let problem = null
      if (approve) problem = await store.approveReschedule(r)
      else await store.declineReschedule(r)
      if (problem) {
        // About the asked time, which a closure now covers (audit finding 11).
        const text = problemText(problem, { ...r, date: to.date, start: to.start })
        setRefused((m) => ({ ...m, [r.id]: { text, at: store.now().getTime() } }))
        return
      }
      setToast(
        approve
          ? `Moved: ${r.customerName}, ${shortDate(to.date)} · ${timeLabel(to.start)}`
          : `Kept: ${r.customerName}, ${shortDate(r.date)} · ${timeLabel(r.start)}`,
      )
    } catch {
      setRefused((m) => ({
        ...m,
        [r.id]: {
          text: "Couldn't save. It may have changed, or check your connection.",
          at: store.now().getTime(),
        },
      }))
    } finally {
      setBusy((b) => {
        const next = new Set(b)
        next.delete(r.id)
        return next
      })
    }
  }

  /** Confirm (BKG-007) or decline (BKG-008): busy per card, a reason on the card if it is refused. */
  async function answer(r: PendingRequest, decline?: string) {
    setBusy((b) => new Set(b).add(r.id))
    setToast('')
    setRefused((m) => ({ ...m, [r.id]: undefined }))
    const verb = decline === undefined ? 'confirm' : 'decline'
    try {
      const problem = decline === undefined ? await store.confirm(r) : await store.decline(r, decline)
      if (problem)
        setRefused((m) => ({ ...m, [r.id]: { text: problemText(problem, r), at: store.now().getTime() } }))
      else
        setToast(
          `${decline === undefined ? 'Confirmed' : 'Declined'}: ${r.customerName}, ${shortDate(r.date)} · ${timeLabel(r.start)}`,
        )
    } catch {
      setRefused((m) => ({
        ...m,
        [r.id]: { text: `Couldn't ${verb}. Check your connection and try again.`, at: store.now().getTime() },
      }))
    } finally {
      setBusy((b) => {
        const next = new Set(b)
        next.delete(r.id)
        return next
      })
      // Close only this card's dialog (she may have opened another meanwhile).
      if (decline !== undefined) setDeclining((d) => (d?.id === r.id ? null : d))
    }
  }

  // An empty answer from the phone's cache is not an answer: never the empty state before the server says so;
  // offline (or "online" with no internet, after a while) the error state instead (CX-013).
  useEffect(() => {
    const gate = serverGate(() => {
      setOffline(true)
    })
    const stop = store.watch(
      (next, meta) => {
        if (
          !gate.shows(
            !next.requests.length || (!next.menu.services.length && !next.menu.packages.length),
            meta,
          )
        )
          return
        setOffline(false)
        setData(next)
      },
      () => {
        setFailed(true)
      },
    )
    return () => {
      gate.stop()
      stop()
    }
  }, [store, attempt])
  useEffect(() => {
    const id = setInterval(() => {
      setTick((n) => n + 1)
    }, 30_000)
    return () => {
      clearInterval(id)
    }
  }, [])
  // ADM-001: on Today the answer's note fades after a few seconds, so the section leaves once nothing waits.
  useEffect(() => {
    if (!embedded || !toast) return
    const id = setTimeout(() => {
      setToast('')
    }, TOAST_MS)
    return () => {
      clearTimeout(id)
    }
  }, [embedded, toast])

  // ADM-001: on Today the same cards sit under a smaller heading, and the section is left out when nothing waits.
  const heading = embedded ? (
    <h2 id="waiting" className="font-heading text-title">
      Waiting for your answer
    </h2>
  ) : (
    <h1 className="font-heading text-display">Requests</h1>
  )
  const frame = embedded ? { 'aria-labelledby': 'waiting' } : {}
  const Frame = embedded ? 'section' : 'div'
  if (failed || offline)
    return (
      <Frame {...frame} data-area="owner-area" className="flex flex-col gap-4">
        {heading}
        <ErrorState
          message="Couldn't load the requests. Check your connection."
          onRetry={() => {
            setFailed(false)
            setOffline(false)
            setAttempt((n) => n + 1)
          }}
        />
      </Frame>
    )
  // On Today nothing shows until the requests are known: no heading that appears and then leaves.
  if (!data && embedded) return null
  if (!data)
    return (
      <Frame {...frame} data-area="owner-area" className="flex flex-col gap-4">
        {heading}
        <Skeleton lines={3} label="Loading requests" />
      </Frame>
    )

  const now = store.now()
  // BKG-013: confirmed bookings she asked to move, apart from the waiting requests.
  // A move past its time to answer leaves the list (the Worker withdraws it), unless she has just tapped it.
  const moving = data.requests.filter(
    (r) =>
      r.status === 'confirmed' &&
      r.reschedule &&
      (rescheduleEnds(r) > now ||
        busy.has(r.id) ||
        now.getTime() - (refused[r.id]?.at ?? -Infinity) < 60_000),
  )
  // BKG-009: suggestions waiting for her answer, apart from the requests waiting for the owner.
  const awaiting = data.requests
    .filter((r) => r.status === 'suggested' && suggestionEnds(r, now) > now)
    .sort((a, b) => suggestionEnds(a, now).getTime() - suggestionEnds(b, now).getTime())
  const waiting = data.requests
    .filter((r) => !r.status || r.status === 'requested')
    // Expired requests leave (V-1) — except one she has just tapped, which stays for a minute with the reason.
    .filter(
      (r) =>
        expiresAt(r, now) > now ||
        busy.has(r.id) ||
        now.getTime() - (refused[r.id]?.at ?? -Infinity) < 60_000,
    )
    .sort((a, b) => (a.createdAt ?? now).getTime() - (b.createdAt ?? now).getTime())

  // The dialogs stay open even if the request leaves the list meanwhile (on Today the cards may all go).
  const dialogs = (
    <>
      {suggesting && (
        <SuggestDialog
          request={suggesting}
          load={loadTimes(suggesting)}
          busy={busy.has(suggesting.id)}
          error={suggestError}
          onSuggest={(date, start) => void suggest(suggesting, date, start)}
          onClose={() => {
            if (!busy.has(suggesting.id)) setSuggesting(null)
          }}
        />
      )}
      {declining && (
        <DeclineDialog
          customerName={declining.customerName}
          busy={busy.has(declining.id)}
          onDecline={(reason) => void answer(declining, reason)}
          onClose={() => {
            // While the decline is being sent it can't be called off: the dialog stays until it is done.
            if (!busy.has(declining.id)) setDeclining(null)
          }}
        />
      )}
    </>
  )
  if (embedded && waiting.length === 0 && moving.length === 0 && !toast) return dialogs

  return (
    <Frame {...frame} data-area="owner-area" className="flex flex-col gap-4">
      {heading}
      {toast && (
        <p role="status" className="rounded-control bg-success-soft p-3 text-success">
          {toast}
        </p>
      )}
      {waiting.length === 0 ? (
        embedded ? null : (
          <EmptyState title="All caught up" text="No requests waiting. New ones appear here straight away." />
        )
      ) : (
        <ul className="flex flex-col gap-3 wide:grid wide:grid-cols-2 wide:items-start">
          {waiting.map((r) => {
            const current = menuMinutes(r.items, data.menu)
            const reason = refused[r.id]?.text
            return (
              <li key={r.id}>
                <article
                  aria-label={`${r.customerName}, ${shortDate(r.date)} ${timeLabel(r.start)}`}
                  className="flex flex-col gap-1 rounded-card border border-line bg-surface p-4"
                >
                  <p className="font-semibold">{r.customerName}</p>
                  <p>
                    {shortDate(r.date)} · {timeLabel(r.start)} · {formatMinutes(r.minutes)}
                  </p>
                  <p className="text-small text-muted">
                    {r.items.map((i) => i.name).join(', ')} · {rupees(r.totalPrice)}
                  </p>
                  {current === null && (
                    <p className="rounded-control bg-danger-soft p-2 text-small text-danger">
                      An item is no longer on the menu: check the length before answering
                    </p>
                  )}
                  {current !== null && current !== r.minutes && (
                    <p className="rounded-control bg-danger-soft p-2 text-small text-danger">
                      Length differs from the menu (now {formatMinutes(current)})
                    </p>
                  )}
                  <p className="text-small text-muted">
                    Auto-declines in {left(expiresAt(r, now), now)} if not answered
                  </p>
                  {reason && (
                    <p role="alert" className="rounded-control bg-danger-soft p-2 text-small text-danger">
                      {reason}
                    </p>
                  )}
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      variant="success"
                      loading={busy.has(r.id)}
                      aria-label={`Confirm ${r.customerName}, ${shortDate(r.date)} ${timeLabel(r.start)}`}
                      onClick={() => void answer(r)}
                    >
                      Confirm
                    </Button>
                    <Button
                      variant="danger"
                      disabled={busy.has(r.id)}
                      aria-label={`Decline ${r.customerName}, ${shortDate(r.date)} ${timeLabel(r.start)}`}
                      onClick={() => {
                        setDeclining(r)
                      }}
                    >
                      Decline
                    </Button>
                  </div>
                  <Button
                    variant="secondary"
                    block
                    disabled={busy.has(r.id)}
                    aria-label={`Suggest another time for ${r.customerName}, ${shortDate(r.date)} ${timeLabel(r.start)}`}
                    onClick={() => {
                      setSuggestError('')
                      setSuggesting(r)
                    }}
                  >
                    Suggest another time
                  </Button>
                </article>
              </li>
            )
          })}
        </ul>
      )}
      {embedded && moving.length > 0 && (
        // BKG-013's answers live on the Requests screen; Today points there (prototype banner).
        <Link
          to="/owner/requests"
          className="flex min-h-tap items-center rounded-control bg-warning-soft p-3 font-semibold text-ink no-underline"
        >
          {`${String(moving.length)} reschedule request${moving.length > 1 ? 's' : ''} waiting: tap to answer`}
        </Link>
      )}
      {!embedded && moving.length > 0 && (
        <section aria-labelledby="moving" className="flex flex-col gap-3">
          <h2 id="moving" className="font-heading text-title">
            Reschedule requests
          </h2>
          <ul className="flex flex-col gap-3">
            {moving.map((r) => {
              const to = r.reschedule ?? { date: r.date, start: r.start }
              return (
                <li key={r.id} className="flex flex-col gap-2 rounded-card border border-line bg-surface p-4">
                  <p className="font-semibold">{r.customerName}</p>
                  <p>{`${shortDate(r.date)} · ${timeLabel(r.start)} → ${shortDate(to.date)} · ${timeLabel(to.start)}`}</p>
                  {refused[r.id] && (
                    <p role="alert" className="rounded-control bg-danger-soft p-2 text-small text-danger">
                      {refused[r.id]?.text}
                    </p>
                  )}
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      variant="success"
                      loading={busy.has(r.id)}
                      aria-label={`Approve ${r.customerName}, ${shortDate(to.date)} ${timeLabel(to.start)}`}
                      onClick={() => void move(r, true)}
                    >
                      Approve
                    </Button>
                    <Button
                      variant="secondary"
                      disabled={busy.has(r.id)}
                      aria-label={`Keep ${r.customerName} at ${shortDate(r.date)} ${timeLabel(r.start)}`}
                      onClick={() => void move(r, false)}
                    >
                      Keep old time
                    </Button>
                  </div>
                </li>
              )
            })}
          </ul>
        </section>
      )}
      {!embedded && awaiting.length > 0 && (
        <section aria-labelledby="awaiting" className="flex flex-col gap-3">
          <h2 id="awaiting" className="font-heading text-title">
            Awaiting her answer
          </h2>
          <ul className="flex flex-col gap-3">
            {awaiting.map((r) => (
              <li key={r.id} className="flex flex-col gap-1 rounded-card border border-line bg-surface p-4">
                <p className="font-semibold">{r.customerName}</p>
                <p>
                  {`Suggested ${shortDate(r.suggestedDate ?? '')} · ${timeLabel(r.suggestedStart ?? '00:00')} (asked ${shortDate(r.date)} · ${timeLabel(r.start)})`}
                </p>
                <p className="text-small text-muted">{`She has until ${answerBy(suggestionEnds(r, now), 0)} to answer`}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
      {dialogs}
    </Frame>
  )
}
