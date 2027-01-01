import { useContext, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { serverGate } from '../firebase/serverAnswer'
import { useSessionUid } from '../notifications/useSessionUid'
import { ErrorState, Skeleton } from '../ui'
import { BookingStoreContext } from './bookingStore'
import { firebaseBookingStore } from './firebaseBookingStore'
import { firebaseMenuStore } from './firebaseMenuStore'
import { MenuStoreContext, type MenuStore } from './menuStore'
import { rebookSelection, type RebookState } from './rebook'
import type { MenuData } from './selection'
import { writeSelection } from './selection'
import { writeSlot } from './slotStore'
import { useI18n } from '../i18n/useI18n'

const PRIMARY =
  'inline-flex min-h-tap items-center justify-center rounded-round bg-primary px-5 font-semibold text-primary-ink'

/**
 * Today's menu, once. `stop` ends the listener early (she left, or her booking failed to load); after the first
 * answer it stops by itself (later, so the store may answer at once). An empty menu from the phone's cache is not an
 * answer: it waits for the server, and fails offline or after a while with no server answer (CX-013).
 */
function menuOnce(store: MenuStore) {
  let stop: () => void = () => undefined
  const promise = new Promise<MenuData>((resolve, reject) => {
    let stopped = false
    const gate = serverGate(() => {
      reject(new Error('menu'))
      end()
    })
    const end = () => {
      gate.stop()
      queueMicrotask(() => {
        if (!stopped) {
          stopped = true
          unsubscribe()
        }
      })
    }
    const unsubscribe = store.watch(
      (d, meta) => {
        if (!gate.shows(!d.services.length && !d.packages.length, meta)) return
        resolve(d)
        end()
      },
      () => {
        reject(new Error('menu'))
        end()
      },
    )
    stop = () => {
      gate.stop()
      if (!stopped) {
        stopped = true
        unsubscribe()
      }
    }
  })
  return {
    promise,
    stop: () => {
      stop()
    },
  }
}

type Outcome = { kind: 'missing' } | { kind: 'none'; left: string[] } | { kind: 'failed' }

/**
 * CX-011 `/booking/:id/again`: Book again. Her past booking's services that she can still book are preselected
 * (ids only, so today's prices) and she goes straight to Pick a time; what is no longer offered is named there.
 */
export default function RebookPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const { t } = useI18n()
  const uid = useSessionUid()
  const injectedBookings = useContext(BookingStoreContext)
  const injectedMenu = useContext(MenuStoreContext)
  const bookings = useMemo(() => injectedBookings ?? firebaseBookingStore(), [injectedBookings])
  const menu = useMemo(() => injectedMenu ?? firebaseMenuStore(), [injectedMenu])
  const [outcome, setOutcome] = useState<{ attempt: number; o: Outcome } | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (uid === undefined) return
    let live = true
    const settle = (o: Outcome) => {
      if (live) setOutcome({ attempt, o })
    }
    if (uid === null) {
      settle({ kind: 'missing' })
      return
    }
    const today = menuOnce(menu)
    Promise.all([bookings.find(id), today.promise])
      .then(([booking, menuNow]) => {
        if (!live) return
        if (!booking) {
          settle({ kind: 'missing' })
          return
        }
        const { selection, left } = rebookSelection(booking.items, menuNow)
        if (selection.services.length + selection.packages.length === 0) {
          settle({ kind: 'none', left })
          return
        }
        writeSelection(selection)
        writeSlot(null)
        void navigate('/book/slots', { replace: true, state: { left } satisfies RebookState })
      })
      .catch(() => {
        today.stop()
        settle({ kind: 'failed' })
      })
    return () => {
      live = false
      today.stop()
    }
  }, [uid, id, bookings, menu, navigate, attempt])

  const o = outcome?.attempt === attempt ? outcome.o : null
  if (!o) return <Skeleton lines={3} label={t('rebook.loadingLabel')} />
  if (o.kind === 'failed')
    return (
      <ErrorState
        message={t('rebook.loadFailed')}
        onRetry={() => {
          setAttempt((n) => n + 1)
        }}
      />
    )
  if (o.kind === 'missing')
    return (
      <div className="flex flex-col gap-4">
        <h1 className="font-heading text-heading">{t('status.notFound')}</h1>
        <Link to="/bookings" className="text-primary underline">
          {t('common.myBookings')}
        </Link>
      </div>
    )
  return (
    <div className="flex flex-col gap-4">
      <h1 className="font-heading text-heading">{t('rebook.none.title')}</h1>
      <p className="text-muted">
        {o.left.length ? t('rebook.none.named', { services: o.left.join(', ') }) : t('rebook.none.text')}
      </p>
      <Link to="/menu" className={`${PRIMARY} self-start`}>
        {t('rebook.seeServices')}
      </Link>
    </div>
  )
}
