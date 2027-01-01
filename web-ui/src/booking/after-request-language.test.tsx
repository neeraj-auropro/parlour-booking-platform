// LNG-002 group C: after the request (status page, change time, my bookings, book again, review) in Telugu.
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactElement } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthBackendContext, type AuthBackend } from '../auth/backend'
import { translate, type MessageKey } from '../i18n/catalogue'
import { formatter } from '../i18n/format'
import type { Params } from '../i18n/translate'
import { fakeAuth } from '../test/fakeAuth'
import { englishLeft, renderInLanguage } from '../test/telugu'
import { answerBy } from './answerBy'
import BookingStatus from './BookingStatus'
import { BookingStoreContext, type BookingStore, type SavedBooking } from './bookingStore'
import { HistoryStoreContext, type HistoryRow, type HistoryStore } from './historyStore'
import LeaveReview from './LeaveReview'
import { MenuStoreContext, type MenuStore } from './menuStore'
import MyBookings from './MyBookings'
import { leftOutNote } from './rebook'
import RebookPage from './RebookPage'
import { ReviewStoreContext, type ReviewStore, type ReviewVisit } from './reviewStore'
import { statusChip, statusSteps } from './statusSteps'

const te = (key: MessageKey, params?: Params) => translate('te', key, params)
const en = (key: MessageKey, params?: Params) => translate('en', key, params)
const f = formatter('te')

/** What the owner or the customer typed: shown exactly as typed in every language (C-083). */
const PARLOUR = 'Rose Parlour'
const SERVICE = 'Fruit facial'
const TYPED = [
  PARLOUR,
  SERVICE,
  'Threading',
  'Closed for a family function',
  'Please be gentle',
  'Lovely, very gentle.',
]

const BOOKING: SavedBooking = {
  customerId: 'guest-1',
  date: '2026-12-16',
  start: '16:00',
  minutes: 60,
  items: [{ kind: 'service', id: 's5', name: SERVICE, minutes: 60, price: 900 }],
  totalPrice: 900,
  note: '',
  expiryHours: 4,
  status: 'requested',
  createdAt: new Date('2026-12-12T04:00:00Z'),
}
// Saturday 12 Dec 2026, 10:00 in India: Wed 16 Dec 16:00 is days away.
const NOW = new Date('2026-12-12T04:30:00Z')

function statusStore(
  booking: SavedBooking,
  { now = NOW, name = PARLOUR, cutoff = 3, phone = '+91 90000 00000' } = {},
) {
  let listener: ((b: SavedBooking | null) => void) | undefined
  const store: BookingStore = {
    now: () => now,
    newId: () => 'x',
    request: vi.fn(),
    find: vi.fn(),
    watch: (_id, cb) => {
      listener = cb
      cb(booking)
      return () => undefined
    },
    watchParlour: (cb) => {
      cb({ cancelCutoffHours: cutoff, phone, name })
      return () => undefined
    },
    rescheduleTimes: vi.fn(() => Promise.resolve({ days: ['2026-12-16', '2026-12-17'], times: ['11:00'] })),
    reschedule: vi.fn(() => Promise.reject(new Error('taken'))),
    accept: vi.fn(() => {
      listener?.({ ...booking, status: 'confirmed', date: '2026-12-17', start: '17:30' })
      return Promise.resolve()
    }),
    cancel: vi.fn(() => {
      listener?.({ ...booking, status: 'cancelled' })
      return Promise.resolve()
    }),
  }
  return store
}

const auth: AuthBackend = {
  ...fakeAuth(),
  watch: (cb) => {
    cb({ uid: 'guest-1', email: null, isAnonymous: true })
    return () => undefined
  },
}

function inTelugu(
  path: string,
  routePath: string,
  page: ReactElement,
  wrap: (ui: ReactElement) => ReactElement,
) {
  return renderInLanguage(
    'te',
    wrap(
      <AuthBackendContext.Provider value={auth}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path={routePath} element={page} />
            <Route path="/book/slots" element={<p>slots</p>} />
          </Routes>
        </MemoryRouter>
      </AuthBackendContext.Provider>,
    ),
  )
}

function statusPage(store: BookingStore) {
  return inTelugu('/booking/b1', '/booking/:id', <BookingStatus />, (ui) => (
    <BookingStoreContext.Provider value={store}>{ui}</BookingStoreContext.Provider>
  ))
}

beforeEach(() => {
  localStorage.clear()
})
afterEach(cleanup)

describe('status page in Telugu (LNG-002 group C)', () => {
  const CASES: [string, Partial<SavedBooking>, MessageKey, MessageKey, MessageKey | null][] = [
    ['requested', {}, 'status.title.requested', 'status.chip.requested', 'status.requested.noAction'],
    [
      'suggested',
      { suggestedDate: '2026-12-17', suggestedStart: '17:30', suggestedAt: new Date('2026-12-12T04:00:00Z') },
      'status.title.suggested',
      'status.chip.suggested',
      'status.suggested.decline',
    ],
    ['confirmed', {}, 'status.title.confirmed', 'status.chip.confirmed', 'status.cancel.button'],
    ['done', {}, 'status.title.done', 'status.chip.done', 'status.done.text'],
    ['declined', {}, 'status.title.declined', 'status.chip.declined', 'status.declined.noReason'],
    ['expired', {}, 'status.title.expired', 'status.chip.expired', 'status.expired.text'],
    ['cancelled', {}, 'status.title.cancelled', 'status.chip.cancelled', 'status.cancelled.text'],
    ['no-show', {}, 'status.title.noShow', 'status.chip.noShow', 'status.noShow.text'],
  ]
  for (const [status, extra, title, chip, text] of CASES)
    it(`AC-1: a ${status} booking reads in Telugu, with no English left`, async () => {
      const { container } = statusPage(statusStore({ ...BOOKING, status, ...extra }))
      expect(await screen.findByRole('heading', { level: 1, name: te(title) })).toBeInTheDocument()
      expect(screen.getByRole('status', { name: te('status.chipLabel') })).toHaveTextContent(te(chip))
      if (text) expect(screen.getAllByText(new RegExp(escape(te(text)))).length).toBeGreaterThan(0)
      expect(screen.getByRole('list', { name: te('status.progressLabel') })).toBeInTheDocument()
      expect(screen.getByRole('link', { name: te('common.myBookings') })).toBeInTheDocument()
      expect(englishLeft(container, TYPED)).toEqual([])
    })

  it('AC-1: the requested page says when the parlour answers by, with Telugu dates and times', async () => {
    statusPage(statusStore(BOOKING))
    const when = answerBy(BOOKING.createdAt as Date, 4, 'te')
    expect(when).toBe(te('status.answerByWhen', { date: f.date('2026-12-12'), time: f.time('13:30') }))
    expect(
      await screen.findByText(new RegExp(escape(te('status.requested.answerBy', { when })))),
    ).toBeInTheDocument()
    expect(
      screen.getByText(
        te('status.whenAt', { date: f.date('2026-12-16'), time: f.time('16:00'), parlour: PARLOUR }),
      ),
    ).toBeInTheDocument()
  })

  it('AC-1: the cancel and change-time dialogs read in Telugu', async () => {
    const store = statusStore({ ...BOOKING, status: 'confirmed' })
    const { container } = statusPage(store)
    await userEvent.click(await screen.findByRole('button', { name: te('status.cancel.button') }))
    const cancel = await screen.findByRole('dialog', { name: te('status.cancel.title') })
    expect(
      within(cancel).getByText(
        te('status.cancel.text', { date: f.date('2026-12-16'), time: f.time('16:00') }),
      ),
    ).toBeInTheDocument()
    expect(englishLeft(document.body, TYPED)).toEqual([])
    await userEvent.click(within(cancel).getByRole('button', { name: te('status.cancel.keep') }))

    await userEvent.click(screen.getByRole('button', { name: te('status.changeTime') }))
    const move = await screen.findByRole('dialog', { name: te('status.move.title') })
    expect(within(move).getByText(te('status.move.text'))).toBeInTheDocument()
    expect(within(move).getByRole('group', { name: te('status.move.dayLabel') })).toBeInTheDocument()
    expect(within(move).getByRole('button', { name: f.date('2026-12-17') })).toBeInTheDocument()
    expect(within(move).getByRole('button', { name: te('status.move.pick') })).toBeDisabled()
    const times = await within(move).findByRole('group', { name: te('status.move.timesLabel') })
    await userEvent.click(within(times).getByRole('button', { name: f.time('11:00') }))
    await userEvent.click(
      within(move).getByRole('button', { name: te('status.move.ask', { time: f.time('11:00') }) }),
    )
    expect(await within(move).findByRole('alert')).toHaveTextContent(te('status.move.failed'))
    expect(within(move).getByRole('button', { name: te('status.move.keep') })).toBeInTheDocument()
    expect(englishLeft(document.body, TYPED)).toEqual([])
    expect(container).toBeTruthy()
  })

  it('AC-2: the parlour name, service names, decline reason and her note show exactly as typed', async () => {
    const { container } = statusPage(
      statusStore({
        ...BOOKING,
        status: 'declined',
        declineReason: 'Closed for a family function',
        note: 'Please be gentle',
      }),
    )
    expect(
      await screen.findByText(te('status.declined.reason', { reason: 'Closed for a family function' })),
    ).toBeInTheDocument()
    expect(screen.getByText(te('status.note', { note: 'Please be gentle' }))).toBeInTheDocument()
    expect(screen.getByText(SERVICE)).toBeInTheDocument()
    expect(screen.getByText(te('status.step.declined', { parlour: PARLOUR }))).toBeInTheDocument()
    expect(englishLeft(container, TYPED)).toEqual([])
  })

  it('AC-3: in Telugu she can still cancel a booking', async () => {
    const store = statusStore({ ...BOOKING, status: 'confirmed' })
    statusPage(store)
    await userEvent.click(await screen.findByRole('button', { name: te('status.cancel.button') }))
    const dialog = await screen.findByRole('dialog', { name: te('status.cancel.title') })
    await userEvent.click(within(dialog).getByRole('button', { name: te('status.cancel.confirm') }))
    expect(store.cancel).toHaveBeenCalledWith('b1')
    expect(
      await screen.findByRole('heading', { level: 1, name: te('status.title.cancelled') }),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: te('common.bookAgain') })).toHaveAttribute(
      'href',
      '/booking/b1/again',
    )
  })

  it('AC-3: in Telugu she can still accept a suggested time', async () => {
    const store = statusStore({
      ...BOOKING,
      status: 'suggested',
      suggestedDate: '2026-12-17',
      suggestedStart: '17:30',
      suggestedAt: new Date('2026-12-12T04:00:00Z'),
    })
    statusPage(store)
    expect(
      await screen.findByText(
        te('status.suggested.instead', {
          newDate: f.date('2026-12-17'),
          newTime: f.time('17:30'),
          date: f.date('2026-12-16'),
          time: f.time('16:00'),
        }),
      ),
    ).toBeInTheDocument()
    await userEvent.click(
      screen.getByRole('button', { name: te('status.accept', { time: f.time('17:30') }) }),
    )
    expect(store.accept).toHaveBeenCalledWith('b1')
    expect(
      await screen.findByRole('heading', { level: 1, name: te('status.title.confirmed') }),
    ).toBeInTheDocument()
  })

  it('V-2: inside the cut-off, the hour count picks the right form in Telugu, and the number to call stays', async () => {
    // 15:30 on the day: half an hour before her 16:00 booking, inside a 1-hour cut-off.
    const { container } = statusPage(
      statusStore({ ...BOOKING, status: 'confirmed' }, { now: new Date('2026-12-16T10:00:00Z'), cutoff: 1 }),
    )
    expect(await screen.findByText(te('status.cutoff.callNumber', { count: 1 }))).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: te('status.callLabel', { phone: '+91 90000 00000' }) }),
    ).toBeInTheDocument()
    expect(englishLeft(container, TYPED)).toEqual([])
  })
})

describe('plural and no-name texts (LNG-002 group C)', () => {
  it('V-2: the cut-off sentence uses one hour / hours in English and గంట / గంటల in Telugu', () => {
    expect(en('status.cutoff.call', { count: 1 })).toBe(
      "It's less than 1 hour before your appointment, so it can't be cancelled here. Please call the parlour.",
    )
    expect(en('status.cutoff.callNumber', { count: 3 })).toBe(
      "It's less than 3 hours before your appointment, so it can't be cancelled here. Please call the parlour:",
    )
    expect(te('status.cutoff.call', { count: 1 })).toContain('1 గంట కంటే')
    expect(te('status.cutoff.call', { count: 3 })).toContain('3 గంటల కంటే')
  })

  it('V-2: with no parlour name the timeline reads as a sentence from its own text, not by capitalising', () => {
    expect(statusSteps('suggested', '')[1].label).toBe('The parlour suggested another time')
    expect(statusSteps('confirmed', '')[1].label).toBe('The parlour answered')
    expect(statusSteps('requested', '')[1].label).toBe('Waiting for the parlour')
    expect(statusSteps('declined', '')[1].label).toBe('Declined by the parlour')
    expect(statusSteps('suggested', '', 'te')[1].label).toBe(te('status.step.suggestedNoName'))
    // a typed name is shown exactly as typed, never changed to start with a capital
    expect(statusSteps('suggested', 'rose parlour')[1].label).toBe('rose parlour suggested another time')
    expect(statusSteps('requested', PARLOUR, 'te')[1].label).toBe(
      te('status.step.waiting', { parlour: PARLOUR }),
    )
  })

  it('V-2: the status page with no parlour name set reads correctly in Telugu', async () => {
    const { container } = statusPage(statusStore({ ...BOOKING, status: 'confirmed' }, { name: '' }))
    expect(await screen.findByText(te('status.step.answeredNoName'))).toBeInTheDocument()
    expect(
      screen.getAllByText(te('status.when', { date: f.date('2026-12-16'), time: f.time('16:00') })),
    ).toHaveLength(2)
    expect(englishLeft(container, TYPED)).toEqual([])
  })

  it('AC-1: the chip and the "no longer offered" note take a language; English stays as before', () => {
    expect(statusChip('no-show', 'te')).toEqual({ label: te('status.chip.noShow'), tone: 'bad' })
    expect(statusChip('no-show')).toEqual({ label: 'No-show', tone: 'bad' })
    expect(leftOutNote(['Fruit facial'])).toBe("Fruit facial is no longer offered, so it isn't included.")
    expect(leftOutNote(['Fruit facial', 'Threading'], 'te')).toBe(
      te('rebook.leftOutMany', { services: 'Fruit facial, Threading' }),
    )
  })
})

const row = (id: string, date: string, status: string, name = SERVICE): HistoryRow => ({
  id,
  booking: { ...BOOKING, date, status, items: [{ kind: 'service', id: 's', name, minutes: 60, price: 900 }] },
})
function historyStore(answer: 'rows' | 'empty' | 'fail', rows: HistoryRow[] = []): HistoryStore {
  return {
    now: () => NOW,
    watch: (_uid, cb, onError) => {
      if (answer === 'fail') queueMicrotask(onError)
      else cb(answer === 'empty' ? [] : rows)
      return () => undefined
    },
  }
}
function bookingsPage(store: HistoryStore) {
  return inTelugu('/bookings', '/bookings', <MyBookings />, (ui) => (
    <HistoryStoreContext.Provider value={store}>{ui}</HistoryStoreContext.Provider>
  ))
}

describe('my bookings in Telugu (LNG-002 group C)', () => {
  it('AC-1: the list: sections, chips and Book again in Telugu; service names as typed (AC-2)', async () => {
    const { container } = bookingsPage(
      historyStore('rows', [
        row('a', '2026-12-16', 'confirmed'),
        row('b', '2026-12-05', 'done', 'Threading'),
      ]),
    )
    expect(await screen.findByRole('heading', { level: 1, name: te('bookings.title') })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: te('bookings.upcoming') })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: te('bookings.past') })).toBeInTheDocument()
    expect(screen.getByText(te('status.chip.confirmed'))).toBeInTheDocument()
    expect(screen.getByText(te('status.chip.done'))).toBeInTheDocument()
    expect(screen.getByText(SERVICE)).toBeInTheDocument()
    expect(
      screen.getByRole('link', {
        name: te('bookings.againLabel', { services: 'Threading', date: f.date('2026-12-05') }),
      }),
    ).toHaveTextContent(te('common.bookAgain'))
    expect(
      screen.getByText(te('status.when', { date: f.date('2026-12-16'), time: f.time('16:00') })),
    ).toBeInTheDocument()
    expect(englishLeft(container, TYPED)).toEqual([])
  })

  it('AC-1: no bookings yet, in Telugu', async () => {
    const { container } = bookingsPage(historyStore('empty'))
    expect(await screen.findByText(te('bookings.empty.title'))).toBeInTheDocument()
    expect(screen.getByText(te('bookings.empty.text'))).toBeInTheDocument()
    expect(screen.getByRole('link', { name: te('bookings.empty.action') })).toBeInTheDocument()
    expect(englishLeft(container, TYPED)).toEqual([])
  })

  it('AC-1: could not load, in Telugu', async () => {
    const { container } = bookingsPage(historyStore('fail'))
    expect(await screen.findByText(te('bookings.loadFailed'))).toBeInTheDocument()
    expect(englishLeft(container, TYPED)).toEqual([])
  })
})

describe('book again in Telugu (LNG-002 group C)', () => {
  function rebookPage(find: () => Promise<SavedBooking | null>, menu: MenuStore) {
    const store = { ...statusStore(BOOKING), find: vi.fn(find) }
    return inTelugu('/booking/b1/again', '/booking/:id/again', <RebookPage />, (ui) => (
      <BookingStoreContext.Provider value={store}>
        <MenuStoreContext.Provider value={menu}>{ui}</MenuStoreContext.Provider>
      </BookingStoreContext.Provider>
    ))
  }
  const emptyMenu: MenuStore = {
    watch: (cb) => {
      queueMicrotask(() => {
        cb({ categories: [], services: [], packages: [] })
      })
      return () => undefined
    },
  }

  it('AC-1: none of her services are offered now: Telugu, with the names as typed (AC-2)', async () => {
    const { container } = rebookPage(() => Promise.resolve(BOOKING), emptyMenu)
    expect(
      await screen.findByRole('heading', { level: 1, name: te('rebook.none.title') }),
    ).toBeInTheDocument()
    expect(screen.getByText(te('rebook.none.named', { services: SERVICE }))).toBeInTheDocument()
    expect(screen.getByRole('link', { name: te('rebook.seeServices') })).toBeInTheDocument()
    expect(englishLeft(container, TYPED)).toEqual([])
  })

  it('AC-1: a booking that is not there, in Telugu', async () => {
    const { container } = rebookPage(() => Promise.resolve(null), emptyMenu)
    expect(await screen.findByRole('heading', { level: 1, name: te('status.notFound') })).toBeInTheDocument()
    expect(englishLeft(container, TYPED)).toEqual([])
  })
})

describe('leave a review in Telugu (LNG-002 group C)', () => {
  const done: SavedBooking = { ...BOOKING, status: 'done', createdAt: null }
  function reviewPage(load: () => Promise<ReviewVisit>) {
    const store = { load: vi.fn(load), submit: vi.fn<ReviewStore['submit']>(() => Promise.resolve()) }
    const view = inTelugu('/booking/b1/review', '/booking/:id/review', <LeaveReview />, (ui) => (
      <ReviewStoreContext.Provider value={store}>{ui}</ReviewStoreContext.Provider>
    ))
    return { ...view, store }
  }

  it('AC-1: the form, its validation and the sent state read in Telugu; her comment stays as typed (AC-2)', async () => {
    const { container, store } = reviewPage(() => Promise.resolve({ booking: done, review: null }))
    expect(await screen.findByRole('heading', { level: 1, name: te('review.title') })).toBeInTheDocument()
    expect(
      await screen.findByText(te('status.when', { date: f.date('2026-12-16'), time: f.time('16:00') })),
    ).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: te('review.send') }))
    expect(await screen.findByRole('alert')).toHaveTextContent(te('review.ratingRequired'))
    expect(screen.getByRole('radiogroup', { name: te('review.ratingLabel') })).toBeInTheDocument()
    const textbox = screen.getByRole('textbox', { name: te('review.commentLabel') })
    expect(textbox).toHaveAttribute('placeholder', te('review.commentPlaceholder'))
    expect(screen.getByText(te('review.publicNote'))).toBeInTheDocument()
    expect(englishLeft(container, TYPED)).toEqual([])
    await userEvent.click(screen.getByRole('radio', { name: te('review.star', { count: 4 }) }))
    expect(screen.getByRole('radio', { name: te('review.star', { count: 1 }) })).toBeInTheDocument()
    await userEvent.type(textbox, 'Lovely, very gentle.')
    await userEvent.click(screen.getByRole('button', { name: te('review.send') }))
    await waitFor(() => {
      expect(store.submit).toHaveBeenCalledWith('b1', 'guest-1', 4, 'Lovely, very gentle.')
    })
    expect(await screen.findByRole('heading', { name: te('review.thanks') })).toBeInTheDocument()
    expect(screen.getByText('Lovely, very gentle.')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: te('home.reviews.starsLabel', { count: 4 }) })).toBeInTheDocument()
    expect(screen.getByText(te('review.sent.pending'))).toBeInTheDocument()
    expect(screen.getByRole('link', { name: te('review.backToBooking') })).toBeInTheDocument()
    expect(englishLeft(container, TYPED)).toEqual([])
  })

  it('AC-1: a visit not done yet, and a load that failed, read in Telugu', async () => {
    const first = reviewPage(() =>
      Promise.resolve({ booking: { ...done, status: 'confirmed' }, review: null }),
    )
    expect(await screen.findByText(te('review.notYet.title'))).toBeInTheDocument()
    expect(screen.getByText(te('review.notYet.text'))).toBeInTheDocument()
    expect(englishLeft(first.container, TYPED)).toEqual([])
    cleanup()
    const second = reviewPage(() => Promise.reject(new Error('offline')))
    expect(await screen.findByText(te('review.loadFailed'))).toBeInTheDocument()
    expect(englishLeft(second.container, TYPED)).toEqual([])
  })

  it('AC-1: an approved review says so in Telugu', async () => {
    const { container } = reviewPage(() =>
      Promise.resolve({ booking: done, review: { rating: 5, comment: '', approved: true } }),
    )
    expect(await screen.findByText(te('review.sent.approved'))).toBeInTheDocument()
    expect(englishLeft(container, TYPED)).toEqual([])
  })
})

function escape(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
