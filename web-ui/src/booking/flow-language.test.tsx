// LNG-002 (group B): the booking flow up to sending the request, in Telugu. English stays exactly as before.
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthBackendContext } from '../auth/backend'
import { translate, type MessageKey } from '../i18n/catalogue'
import { formatter } from '../i18n/format'
import { useI18n } from '../i18n/useI18n'
import { fakeAuth } from '../test/fakeAuth'
import { englishLeft, renderInLanguage } from '../test/telugu'
import type { Held, ParlourSettings } from './availability'
import { daySlots } from './availability'
import BookDetails from './BookDetails'
import { BookingStoreContext, type BookingStore } from './bookingStore'
import ConfirmPage from './ConfirmPage'
import { CustomerStoreContext, type CustomerStore } from './customerStore'
import MenuPage from './MenuPage'
import { MenuStoreContext, type MenuStore } from './menuStore'
import { formatMinutes } from './packages'
import { checkName, checkPhone } from './phone'
import { rulesForCustomers, type RequestRules } from './requestRules'
import { selectionTotals, writeSelection, type MenuData } from './selection'
import SlotsPage from './SlotsPage'
import { SlotStoreContext, writeSlot, type SlotData, type SlotStore } from './slotStore'

// Several screens and many taps per test: more time than the default on a slow machine.
vi.setConfig({ testTimeout: 20_000 })

const te = (k: MessageKey, p?: Record<string, string | number>) => translate('te', k, p)
const fmt = formatter('te')

// ── Menu ─────────────────────────────────────────────────────────────────────────────────────────────
const MENU: MenuData = {
  categories: [
    { id: 'face', name: 'Facial', order: 1 },
    { id: 'brow', name: 'Threading', order: 2 },
  ],
  services: [
    {
      id: 'facial',
      categoryId: 'face',
      name: 'Fruit facial',
      minutes: 60,
      price: 800,
      order: 1,
      visible: true,
      description: 'Gentle glow for dry skin',
    },
    {
      id: 'thread',
      categoryId: 'brow',
      name: 'Eyebrow threading',
      minutes: 15,
      price: 50,
      order: 2,
      visible: true,
    },
    { id: 'lip', categoryId: 'brow', name: 'Upper lip', minutes: 10, price: 30, order: 3, visible: true },
    { id: 'chin', categoryId: 'brow', name: 'Chin', minutes: 10, price: 30, order: 4, visible: true },
    { id: 'fore', categoryId: 'brow', name: 'Forehead', minutes: 10, price: 30, order: 5, visible: true },
  ],
  packages: [
    { id: 'p1', name: 'Glow', price: 820, serviceIds: ['facial', 'thread'], order: 1, visible: true },
  ],
}
const MENU_TYPED = [
  'Facial',
  'Fruit facial',
  'Threading',
  'Eyebrow threading',
  'Upper lip',
  'Chin',
  'Forehead',
  'Glow',
  'Gentle glow for dry skin',
]

function menuStore(data: MenuData | 'never' | 'fail' = MENU) {
  let listener: ((d: MenuData) => void) | undefined
  const store: MenuStore & { push: (d: MenuData) => void } = {
    watch: vi.fn((cb: (d: MenuData) => void, onError?: (e: unknown) => void) => {
      listener = cb
      if (data === 'fail') onError?.(new Error('denied'))
      else if (data !== 'never') cb(data)
      return () => undefined
    }),
    push: (d) => {
      listener?.(d)
    },
  }
  return store
}

function showMenu(lang: 'te' | 'en', store: MenuStore = menuStore()) {
  const router = createMemoryRouter(
    [
      { path: '/menu', element: <MenuPage /> },
      { path: '/book/slots', element: <p>slots</p> },
    ],
    { initialEntries: ['/menu'] },
  )
  const view = renderInLanguage(
    lang,
    <MenuStoreContext.Provider value={store}>
      <RouterProvider router={router} />
    </MenuStoreContext.Provider>,
  )
  return { ...view, router }
}

// ── Pick a time ──────────────────────────────────────────────────────────────────────────────────────
const SETTINGS: ParlourSettings = {
  hours: {
    mon: { open: '10:00', close: '20:00' },
    tue: null,
    wed: { open: '10:00', close: '12:00' },
    thu: { open: '10:00', close: '20:00' },
    fri: { open: '10:00', close: '20:00' },
    sat: { open: '10:00', close: '20:00' },
    sun: { open: '10:00', close: '14:00' },
  },
  breaks: [],
  rules: {
    windowDays: 3,
    minNoticeHours: 0,
    slotStepMinutes: 30,
    requestExpiryHours: 4,
    cancelCutoffHours: 3,
  },
  capacity: 1,
}
const SLOT_DATA: SlotData = {
  settings: SETTINGS,
  blocks: [],
  menu: {
    categories: [{ id: 'face', name: 'Facial', order: 1 }],
    services: [
      {
        id: 'facial',
        categoryId: 'face',
        name: 'Fruit facial',
        minutes: 60,
        price: 800,
        order: 1,
        visible: true,
      },
    ],
    packages: [],
  },
}
// Monday 14 Dec 2026, 20:00 in India: the strip shows Mon 14 (no times left) … Thu 17.
const SLOTS_NOW = new Date('2026-12-14T14:30:00Z')

function slotStore(data: SlotData | 'never' | 'fail' = SLOT_DATA, held: Record<string, Held> = {}) {
  const store: SlotStore = {
    now: () => SLOTS_NOW,
    watch: vi.fn((cb: (d: SlotData) => void, onError?: (e: unknown) => void) => {
      if (data === 'fail') onError?.(new Error('denied'))
      else if (data !== 'never') cb(data)
      return () => undefined
    }),
    watchHeld: vi.fn((date: string, cb: (h: Held) => void) => {
      cb(held[date] ?? {})
      return () => undefined
    }),
  }
  return store
}

function showSlots(store: SlotStore = slotStore()) {
  const router = createMemoryRouter(
    [
      { path: '/book/slots', element: <SlotsPage /> },
      { path: '/book/details', element: <p>details step</p> },
      { path: '/menu', element: <p>menu</p> },
    ],
    { initialEntries: ['/book/slots'] },
  )
  const view = renderInLanguage(
    'te',
    <SlotStoreContext.Provider value={store}>
      <RouterProvider router={router} />
    </SlotStoreContext.Provider>,
  )
  return { ...view, router }
}

// ── Your details ─────────────────────────────────────────────────────────────────────────────────────
function showDetails() {
  const auth = fakeAuth()
  auth.emit(null)
  const store: CustomerStore = {
    saveDetails: vi.fn(() => Promise.resolve()),
    loadDetails: vi.fn(() => Promise.resolve(null)),
  }
  const router = createMemoryRouter(
    [
      { path: '/book/details', element: <BookDetails /> },
      { path: '/book/confirm', element: <p>confirm step</p> },
    ],
    { initialEntries: ['/book/details'] },
  )
  const view = renderInLanguage(
    'te',
    <AuthBackendContext.Provider value={auth}>
      <CustomerStoreContext.Provider value={store}>
        <RouterProvider router={router} />
      </CustomerStoreContext.Provider>
    </AuthBackendContext.Provider>,
  )
  return { ...view, router, store }
}

// ── Review & request ─────────────────────────────────────────────────────────────────────────────────
const CONFIRM_DATA: SlotData = {
  settings: {
    ...SETTINGS,
    hours: { ...SETTINGS.hours, wed: { open: '10:00', close: '20:00' } },
    rules: {
      windowDays: 7,
      minNoticeHours: 2,
      slotStepMinutes: 30,
      requestExpiryHours: 4,
      cancelCutoffHours: 3,
    },
  },
  blocks: [],
  menu: {
    categories: [{ id: 'face', name: 'Facial', order: 1 }],
    services: [
      {
        id: 'facial',
        categoryId: 'face',
        name: 'Fruit facial',
        minutes: 60,
        price: 800,
        order: 1,
        visible: true,
      },
      {
        id: 'brow',
        categoryId: 'face',
        name: 'Eyebrow threading',
        minutes: 15,
        price: 60,
        order: 2,
        visible: true,
      },
      { id: 's3', categoryId: 'face', name: 'Upper lip', minutes: 10, price: 30, order: 3, visible: true },
      { id: 's4', categoryId: 'face', name: 'Chin', minutes: 10, price: 30, order: 4, visible: true },
      { id: 's5', categoryId: 'face', name: 'Forehead', minutes: 10, price: 30, order: 5, visible: true },
    ],
    packages: [],
  },
}
// Monday 14 Dec 2026, 10:00 in India; the chosen time is Wednesday 16 Dec, 11:00.
const CONFIRM_NOW = new Date('2026-12-14T04:30:00Z')

function showConfirm({
  data = CONFIRM_DATA,
  held = {},
  customers = {
    saveDetails: () => Promise.resolve(),
    loadDetails: () => Promise.resolve({ name: 'Sneha', phone: '9876543210', guest: true }),
  },
}: { data?: SlotData | 'never' | 'fail'; held?: Held; customers?: CustomerStore } = {}) {
  const auth = fakeAuth()
  auth.emit({ uid: 'guest-1', email: null, isAnonymous: true })
  const slots: SlotStore = {
    now: () => CONFIRM_NOW,
    watch: (cb, onError) => {
      if (data === 'fail') onError()
      else if (data !== 'never') cb(data)
      return () => undefined
    },
    watchHeld: (_date, cb) => {
      cb(held)
      return () => undefined
    },
  }
  const bookings = {
    newId: () => 'b1',
    request: vi.fn(() => Promise.resolve()),
    find: vi.fn(() => Promise.resolve(null)),
  } as unknown as BookingStore
  const router = createMemoryRouter(
    [
      { path: '/book/confirm', element: <ConfirmPage /> },
      { path: '/booking/:id', element: <p>status</p> },
    ],
    { initialEntries: [{ pathname: '/book/confirm', state: { note: 'sensitive skin' } }] },
  )
  return renderInLanguage(
    'te',
    <AuthBackendContext.Provider value={auth}>
      <CustomerStoreContext.Provider value={customers}>
        <SlotStoreContext.Provider value={slots}>
          <BookingStoreContext.Provider value={bookings}>
            <RouterProvider router={router} />
          </BookingStoreContext.Provider>
        </SlotStoreContext.Provider>
      </CustomerStoreContext.Provider>
    </AuthBackendContext.Provider>,
  )
}
const CONFIRM_TYPED = ['Fruit facial', 'Eyebrow threading', 'Sneha', 'sensitive skin']

beforeEach(() => {
  sessionStorage.clear()
  localStorage.clear()
})
afterEach(cleanup)

describe('LNG-002 menu in Telugu', () => {
  it('AC-1: menu: headings, buttons, bar and package line are Telugu, with no English left', async () => {
    const { container } = showMenu('te')
    expect(await screen.findByRole('heading', { level: 1, name: te('menu.title') })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: te('menu.categoriesLabel') })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: te('menu.allCategories') })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: te('menu.packages.title') })).toBeInTheDocument()
    const bar = screen.getByRole('region', { name: te('menu.selectionLabel') })
    expect(within(bar).getByText(te('menu.nothingSelected'))).toBeInTheDocument()
    expect(within(bar).getByText(te('menu.pickAtLeastOne'))).toBeInTheDocument()
    expect(within(bar).getByText(te('menu.pickTime'))).toBeInTheDocument()
    const facial = screen.getByRole('button', { name: /^Fruit facial/ })
    expect(within(facial).getByText(te('menu.add'))).toBeInTheDocument()
    expect(within(facial).getByText(te('common.duration.hours', { count: 1 }))).toBeInTheDocument()
    expect(
      screen.getByText(
        te('menu.packages.summary', {
          duration: te('common.duration.hoursMinutes', {
            hours: te('common.duration.hours', { count: 1 }),
            minutes: te('common.duration.minutes', { count: 15 }),
          }),
          saving: fmt.money(30),
        }),
      ),
    ).toBeInTheDocument()
    expect(englishLeft(container, MENU_TYPED)).toEqual([])
  })

  it('AC-1: menu: picking shows the Telugu count, total and "added" state', async () => {
    const { container } = showMenu('te')
    await userEvent.click(await screen.findByRole('button', { name: /^Fruit facial/ }))
    const bar = screen.getByRole('region', { name: te('menu.selectionLabel') })
    expect(within(bar).getByText(te('menu.selectedCount', { count: 1 }))).toBeInTheDocument()
    expect(
      within(bar).getByText(
        te('menu.totals', { price: fmt.money(800), duration: te('common.duration.hours', { count: 1 }) }),
      ),
    ).toBeInTheDocument()
    expect(within(bar).getByRole('link', { name: te('menu.pickTime') })).toBeInTheDocument()
    expect(screen.getByText(te('menu.added'))).toBeInTheDocument()
    expect(englishLeft(container, MENU_TYPED)).toEqual([])
  })

  it('AC-1: menu: loading, empty and error states are Telugu', async () => {
    const loading = showMenu('te', menuStore('never'))
    expect(screen.getByRole('status', { name: te('menu.loadingLabel') })).toBeInTheDocument()
    expect(englishLeft(loading.container)).toEqual([])
    cleanup()

    const empty = showMenu('te', menuStore({ categories: [], services: [], packages: [] }))
    expect(await screen.findByText(te('menu.empty.title'))).toBeInTheDocument()
    expect(screen.getByText(te('menu.empty.text'))).toBeInTheDocument()
    expect(englishLeft(empty.container)).toEqual([])
    cleanup()

    const failed = showMenu('te', menuStore('fail'))
    expect(await screen.findByText(te('menu.loadFailed'))).toBeInTheDocument()
    expect(screen.getByText(te('common.retryHint'))).toBeInTheDocument()
    expect(englishLeft(failed.container)).toEqual([])
  })

  it('AC-1: menu: the limit, "already included" and "taken off" notes are Telugu', async () => {
    showMenu('te')
    const user = userEvent.setup()
    for (const name of ['Eyebrow threading', 'Upper lip', 'Chin', 'Forehead'])
      await user.click(await screen.findByRole('button', { name: new RegExp(`^${name}`) }))
    await user.click(screen.getByRole('button', { name: /^Fruit facial/ }))
    expect(screen.getByRole('status')).toHaveTextContent(te('menu.limitReached', { max: fmt.number(4) }))
    // a package that covers a picked service takes it off
    await user.click(screen.getByRole('button', { name: /^Upper lip/ }))
    await user.click(screen.getByRole('button', { name: /^Chin/ }))
    await user.click(screen.getByRole('button', { name: /^Glow/ }))
    expect(screen.getByRole('status')).toHaveTextContent(
      te('menu.packageReplacesOne', { package: 'Glow', services: 'Eyebrow threading' }),
    )
    await user.click(screen.getByRole('button', { name: /^Fruit facial/ }))
    expect(screen.getByRole('status')).toHaveTextContent(
      te('menu.alreadyInPackage', { service: 'Fruit facial', package: 'Glow' }),
    )
  })

  it('AC-2: service, category and package names and descriptions are shown exactly as typed in Telugu', async () => {
    showMenu('te')
    expect(await screen.findByRole('heading', { name: 'Facial' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Threading' })).toBeInTheDocument()
    expect(screen.getByText('Fruit facial')).toBeInTheDocument()
    expect(screen.getByTestId('service-description')).toHaveTextContent('Gentle glow for dry skin')
    expect(screen.getByText('Glow')).toBeInTheDocument()
    expect(screen.getByText('Fruit facial, Eyebrow threading')).toBeInTheDocument()
  })

  it('V-2: menu: "no longer offered" has a one-name and a several-names sentence in both languages', async () => {
    writeSelection({ services: ['thread', 'lip'], packages: [] })
    const store = menuStore()
    showMenu('te', store)
    await screen.findByRole('heading', { level: 1 })
    store.push({
      ...MENU,
      services: MENU.services.map((s) => (s.id === 'thread' ? { ...s, visible: false } : s)),
    })
    expect(await screen.findByText(te('menu.droppedOne', { items: 'Eyebrow threading' }))).toBeInTheDocument()
    cleanup()

    writeSelection({ services: ['thread', 'lip'], packages: [] })
    const en = menuStore()
    showMenu('en', en)
    await screen.findByRole('heading', { level: 1 })
    en.push({
      ...MENU,
      services: MENU.services.map((s) =>
        s.id === 'thread' || s.id === 'lip' ? { ...s, visible: false } : s,
      ),
    })
    expect(
      await screen.findByText("Eyebrow threading, Upper lip are no longer offered, so they aren't counted."),
    ).toBeInTheDocument()
    expect(translate('en', 'menu.droppedOne', { items: 'Chin' })).toBe(
      "Chin is no longer offered, so it isn't counted.",
    )
    expect(translate('en', 'menu.selectedCount', { count: 2 })).toBe('2 selected')
    expect(te('menu.droppedMany', { items: 'A, B' })).not.toBe(te('menu.droppedOne', { items: 'A, B' }))
  })

  it("V-2: durations and the helpers' texts take the language; English is unchanged", () => {
    expect(formatMinutes(45)).toBe('45 min')
    expect(formatMinutes(60)).toBe('1 hr')
    expect(formatMinutes(135)).toBe('2 hr 15 min')
    expect(formatMinutes(1, 'te')).toBe(te('common.duration.minutes', { count: 1 }))
    expect(formatMinutes(75, 'te')).toBe(
      te('common.duration.hoursMinutes', {
        hours: te('common.duration.hours', { count: 1 }),
        minutes: te('common.duration.minutes', { count: 15 }),
      }),
    )
    expect(formatMinutes(120, 'te')).toBe(te('common.duration.hours', { count: 2 }))
    expect(te('common.duration.hours', { count: 1 })).not.toBe(
      te('common.duration.hours', { count: 2 }).replace('2', '1'),
    )
    const empty = selectionTotals({ services: [], packages: [] }, MENU, 'te')
    expect(empty.label).toBe(te('menu.pickAtLeastOne'))
    expect(selectionTotals({ services: [], packages: [] }, MENU).label).toBe('Pick at least one')
    // items gone from the menu entirely have no name: counted, never a translated stand-in inside a sentence
    const gone = selectionTotals({ services: ['x'], packages: ['y'] }, MENU, 'te')
    expect(gone.dropped).toEqual([])
    expect(gone.droppedUnnamed).toBe(2)
    expect(translate('en', 'menu.droppedUnnamed', { count: 1 })).toBe(
      "1 item you picked is no longer offered, so it isn't counted.",
    )
    expect(translate('en', 'menu.droppedUnnamed', { count: 2 })).toBe(
      "2 items you picked are no longer offered, so they aren't counted.",
    )
    expect(te('menu.droppedUnnamed', { count: 2 })).not.toBe(
      te('menu.droppedUnnamed', { count: 1 }).replace('1', '2'),
    )
  })
})

describe('LNG-002 pick a time in Telugu', () => {
  beforeEach(() => {
    sessionStorage.setItem('parlour.selection', JSON.stringify({ services: ['facial'], packages: [] }))
  })

  it('AC-1: pick a time: days, times, full times and the rule line are Telugu, with no English left', async () => {
    const { container } = showSlots(
      slotStore(SLOT_DATA, { '2026-12-16': { a: { start: '10:30', minutes: 30 } } }),
    )
    expect(await screen.findByRole('heading', { level: 1, name: te('slots.title') })).toBeInTheDocument()
    const days = screen.getByRole('group', { name: te('slots.dayLabel') })
    expect(
      within(days).getByRole('button', {
        name: te('slots.dayClosedLabel', { date: fmt.date('2026-12-15') }),
      }),
    ).toBeInTheDocument()
    expect(within(days).getByRole('button', { name: fmt.date('2026-12-16') })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    const free = await screen.findByRole('group', { name: te('slots.timesLabel') })
    expect(
      within(free).getByRole('button', { name: te('slots.fullTimeLabel', { time: fmt.time('10:00') }) }),
    ).toBeDisabled()
    expect(within(free).getByRole('button', { name: fmt.time('11:00') })).toBeEnabled()
    expect(
      screen.getByText(
        `${te('slots.fitNote', { duration: te('common.duration.hours', { count: 1 }) })} ${te('slots.rule.window', { count: 3 })}`,
      ),
    ).toBeInTheDocument()
    const bar = screen.getByRole('region', { name: te('slots.yourTimeLabel') })
    expect(within(bar).getByText(te('slots.noTime'))).toBeInTheDocument()
    expect(within(bar).getByText(te('slots.noTimeHint'))).toBeInTheDocument()
    expect(englishLeft(container)).toEqual([])
  })

  it('AC-1: pick a time: a weekly day off says so in Telugu', async () => {
    const { container } = showSlots()
    const days = await screen.findByRole('group', { name: te('slots.dayLabel') })
    await userEvent.click(
      within(days).getByRole('button', {
        name: te('slots.dayClosedLabel', { date: fmt.date('2026-12-15') }),
      }),
    )
    expect(screen.getByText(te('slots.closedDay.title'))).toBeInTheDocument()
    expect(screen.getByText(te('slots.closedWeekday', { day: fmt.weekday('tue') }))).toBeInTheDocument()
    expect(englishLeft(container)).toEqual([])
  })

  it('AC-1/AC-2: pick a time: a blocked day shows her reason as typed, or the Telugu "closed"; a closed range too', async () => {
    const blocks = [
      { id: 'b1', from: '2026-12-17', to: '2026-12-17', start: null, end: null, reason: 'Family function' },
      { id: 'b2', from: '2026-12-14', to: '2026-12-14', start: null, end: null, reason: '' },
      { id: 'b3', from: '2026-12-16', to: '2026-12-16', start: '11:00', end: '11:30', reason: '' },
    ]
    const { container } = showSlots(slotStore({ ...SLOT_DATA, blocks }))
    const days = await screen.findByRole('group', { name: te('slots.dayLabel') })
    expect(
      screen.getByText(
        te('slots.closure', {
          start: fmt.time('11:00'),
          end: fmt.time('11:30'),
          reason: te('common.closed'),
        }),
      ),
    ).toBeInTheDocument()
    await userEvent.click(
      within(days).getByRole('button', {
        name: te('slots.dayClosedLabel', { date: fmt.date('2026-12-17') }),
      }),
    )
    expect(screen.getByText('Family function')).toBeInTheDocument()
    await userEvent.click(
      within(days).getByRole('button', {
        name: te('slots.dayClosedLabel', { date: fmt.date('2026-12-14') }),
      }),
    )
    expect(screen.getByText(te('slots.closedDay.title'))).toBeInTheDocument()
    expect(screen.getByText(te('common.closed'))).toBeInTheDocument()
    expect(englishLeft(container, ['Family function'])).toEqual([])
  })

  it('AC-1: pick a time: a fully booked day and a day with no times left say so in Telugu', async () => {
    const full = { a: { start: '10:00', minutes: 120 } }
    const { container } = showSlots(slotStore(SLOT_DATA, { '2026-12-16': full }))
    expect(await screen.findByText(te('slots.fullyBooked.title'))).toBeInTheDocument()
    expect(screen.getByText(te('slots.tryAnotherDay'))).toBeInTheDocument()
    expect(englishLeft(container)).toEqual([])
    const days = screen.getByRole('group', { name: te('slots.dayLabel') })
    await userEvent.click(within(days).getByRole('button', { name: fmt.date('2026-12-14') }))
    expect(screen.getByText(te('slots.noTimes.title'))).toBeInTheDocument()
  })

  it('AC-1: pick a time: loading, error and "pick a service first" are Telugu', async () => {
    const loading = showSlots(slotStore('never'))
    expect(screen.getByRole('status', { name: te('slots.loadingLabel') })).toBeInTheDocument()
    expect(englishLeft(loading.container)).toEqual([])
    cleanup()

    const failed = showSlots(slotStore('fail'))
    expect(await screen.findByText(te('slots.loadFailed'))).toBeInTheDocument()
    expect(englishLeft(failed.container)).toEqual([])
    cleanup()

    sessionStorage.clear()
    const none = showSlots()
    expect(await screen.findByText(te('slots.noService.title'))).toBeInTheDocument()
    expect(screen.getByText(te('slots.noService.text'))).toBeInTheDocument()
    expect(screen.getByRole('link', { name: te('slots.seeServices') })).toBeInTheDocument()
    expect(englishLeft(none.container)).toEqual([])
  })

  it('AC-3: pick a time in Telugu: picking a time and continuing works', async () => {
    const { router } = showSlots()
    const free = await screen.findByRole('group', { name: te('slots.timesLabel') })
    await userEvent.click(within(free).getByRole('button', { name: fmt.time('11:00') }))
    const bar = screen.getByRole('region', { name: te('slots.yourTimeLabel') })
    expect(within(bar).getByText(fmt.time('11:00'))).toBeInTheDocument()
    expect(within(bar).getByText(fmt.date('2026-12-16'))).toBeInTheDocument()
    await userEvent.click(within(bar).getByRole('link', { name: te('common.continue') }))
    expect(router.state.location.pathname).toBe('/book/details')
  })

  it('AC-1: pick a time: a chosen time that is gone or taken says so in Telugu', async () => {
    writeSlot({ date: '2026-12-16', time: '10:00' })
    showSlots(slotStore(SLOT_DATA, { '2026-12-16': { a: { start: '10:00', minutes: 30 } } }))
    expect(await screen.findByText(te('slots.taken', { time: fmt.time('10:00') }))).toBeInTheDocument()
    cleanup()
    writeSlot({ date: '2026-12-16', time: '19:00' })
    showSlots()
    expect(
      await screen.findByText(te('slots.gone', { time: fmt.time('19:00'), date: fmt.date('2026-12-16') })),
    ).toBeInTheDocument()
  })

  it('V-2: the day closed texts take the language; English is unchanged', () => {
    const at = (date: string, blocks: SlotData['blocks'] = [], lang?: 'te') =>
      daySlots({ date, now: SLOTS_NOW, settings: SETTINGS, blocks, held: {}, minutes: 60, lang })
    expect(at('2026-12-15').closed).toBe('Closed on Tuesdays')
    expect(at('2026-12-15', [], 'te').closed).toBe(te('slots.closedWeekday', { day: fmt.weekday('tue') }))
    const block = [{ id: 'b', from: '2026-12-16', to: '2026-12-16', start: null, end: null, reason: ' ' }]
    expect(at('2026-12-16', block).closed).toBe('Closed')
    expect(at('2026-12-16', block, 'te').closed).toBe(te('common.closed'))
  })
})

describe('LNG-002 your details in Telugu', () => {
  it('AC-1: your details: labels, intro and buttons are Telugu, with no English left', async () => {
    const { container } = showDetails()
    expect(await screen.findByRole('heading', { name: te('details.title') })).toBeInTheDocument()
    expect(screen.getByText(te('details.intro'))).toBeInTheDocument()
    expect(screen.getByLabelText(te('details.name.field'))).toBeInTheDocument()
    expect(screen.getByLabelText(te('details.phone.field'))).toBeInTheDocument()
    expect(screen.getByLabelText(te('details.note.field'))).toHaveAttribute(
      'placeholder',
      te('details.note.placeholder'),
    )
    expect(screen.getByRole('link', { name: te('details.backLabel') })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: te('details.googleSignIn') })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: te('details.submit') })).toBeInTheDocument()
    expect(englishLeft(container)).toEqual([])
  })

  it('AC-3: your details in Telugu: a bad phone or no name shows the Telugu message and does not continue; a good one continues', async () => {
    const { router, store, container } = showDetails()
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText(te('details.phone.field')), '12345')
    await user.click(screen.getByRole('button', { name: te('details.submit') }))
    expect(await screen.findByText(te('details.phone.invalid'))).toBeInTheDocument()
    expect(screen.getByText(te('details.name.required'))).toBeInTheDocument()
    expect(store.saveDetails).not.toHaveBeenCalled()
    expect(router.state.location.pathname).toBe('/book/details')
    expect(englishLeft(container)).toEqual([])

    await user.clear(screen.getByLabelText(te('details.phone.field')))
    await user.type(screen.getByLabelText(te('details.phone.field')), '5876543210')
    await user.type(screen.getByLabelText(te('details.name.field')), 'Sneha')
    await user.click(screen.getByRole('button', { name: te('details.submit') }))
    expect(await screen.findByText(te('details.phone.prefix'))).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/book/details')

    await user.clear(screen.getByLabelText(te('details.phone.field')))
    await user.type(screen.getByLabelText(te('details.phone.field')), '9876543210')
    await user.click(screen.getByRole('button', { name: te('details.submit') }))
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/book/confirm')
    })
  })

  it('V-2: the phone and name checks take the language; English is unchanged', () => {
    expect(checkPhone('123')).toEqual({ ok: false, message: 'Enter a 10-digit mobile number.' })
    expect(checkPhone('123', 'te')).toEqual({ ok: false, message: te('details.phone.invalid') })
    expect(checkPhone('5876543210', 'te')).toEqual({ ok: false, message: te('details.phone.prefix') })
    expect(checkName('')).toBe('Enter your name.')
    expect(checkName('x'.repeat(61), 'te')).toBe(te('details.name.tooLong'))
  })
})

describe('LNG-002 review & request in Telugu', () => {
  beforeEach(() => {
    writeSelection({ services: ['facial', 'brow'], packages: [] })
    writeSlot({ date: '2026-12-16', time: '11:00' })
  })

  it('AC-1: review & request: cards, total, rules and the button are Telugu, with no English left', async () => {
    const { container } = showConfirm()
    expect(await screen.findByRole('heading', { level: 1, name: te('confirm.title') })).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: te('confirm.whenHeading') })).toBeInTheDocument()
    expect(screen.getByText(`${fmt.date('2026-12-16')} · ${fmt.time('11:00')}`)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: te('confirm.servicesHeading') })).toBeInTheDocument()
    expect(screen.getByText(te('confirm.total'))).toBeInTheDocument()
    expect(screen.getByText(fmt.money(860))).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: te('confirm.detailsHeading') })).toBeInTheDocument()
    expect(screen.getByText(te('confirm.note', { note: 'sensitive skin' }))).toBeInTheDocument()
    expect(screen.getByRole('link', { name: te('confirm.changeDetails') })).toBeInTheDocument()
    expect(screen.getByText(te('slots.rule.expiry', { count: 4 }))).toBeInTheDocument()
    expect(screen.getByRole('button', { name: te('confirm.submit') })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: te('confirm.backLabel') })).toBeInTheDocument()
    expect(englishLeft(container, CONFIRM_TYPED)).toEqual([])
  })

  it('AC-2: review & request: service names and her note are shown exactly as typed', async () => {
    showConfirm()
    expect(await screen.findByText('Fruit facial')).toBeInTheDocument()
    expect(screen.getByText('Eyebrow threading')).toBeInTheDocument()
    expect(screen.getByText(/Sneha/)).toBeInTheDocument()
  })

  it('AC-1: review & request: loading, error, nothing picked, limit and no time are Telugu', async () => {
    const loading = showConfirm({ data: 'never' })
    expect(screen.getByRole('status', { name: te('confirm.loadingLabel') })).toBeInTheDocument()
    expect(englishLeft(loading.container)).toEqual([])
    cleanup()

    showConfirm({ data: 'fail' })
    expect(await screen.findByText(te('confirm.loadFailed'))).toBeInTheDocument()
    cleanup()

    writeSelection({ services: [], packages: [] })
    const none = showConfirm()
    expect(await screen.findByText(te('confirm.nothingPicked'))).toBeInTheDocument()
    expect(screen.getByRole('link', { name: te('confirm.chooseServices') })).toBeInTheDocument()
    expect(englishLeft(none.container)).toEqual([])
    cleanup()

    writeSelection({ services: ['facial', 'brow', 's3', 's4', 's5'], packages: [] })
    showConfirm()
    expect(await screen.findByText(te('menu.limitReached', { max: fmt.number(4) }))).toBeInTheDocument()
    expect(screen.getByRole('link', { name: te('confirm.changeServices') })).toBeInTheDocument()
    cleanup()

    writeSelection({ services: ['facial'], packages: [] })
    writeSlot(null)
    showConfirm()
    expect(await screen.findByText(te('confirm.noTime'))).toBeInTheDocument()
    expect(screen.getByRole('link', { name: te('confirm.pickTime') })).toBeInTheDocument()
  })

  it('AC-1: review & request: a time no longer free offers the nearest times in Telugu', async () => {
    const { container } = showConfirm({ held: { x: { start: '11:00', minutes: 60 } } })
    expect(
      await screen.findByText(
        te('confirm.unavailable', { date: fmt.date('2026-12-16'), time: fmt.time('11:00') }),
      ),
    ).toBeInTheDocument()
    expect(screen.getByRole('group', { name: te('confirm.nearestLabel') })).toBeInTheDocument()
    expect(screen.getByText(te('confirm.nearestIntro'))).toBeInTheDocument()
    expect(screen.getByRole('link', { name: te('confirm.pickAnother') })).toBeInTheDocument()
    expect(englishLeft(container, CONFIRM_TYPED)).toEqual([])
  })
})

describe('LNG-002 booking rules (V-2)', () => {
  const rules = (r: Partial<RequestRules>): RequestRules => ({
    windowDays: 14,
    minNoticeHours: 2,
    requestExpiryHours: 3,
    cancelCutoffHours: 4,
    ...r,
  })

  it('V-2: each count in the rules picks its own plural form, in both languages', () => {
    expect(rulesForCustomers(rules({ minNoticeHours: 1, windowDays: 1 }))[0]).toBe(
      'Book at least 1 hour ahead, up to 1 day.',
    )
    expect(rulesForCustomers(rules({}))[0]).toBe('Book at least 2 hours ahead, up to 14 days.')
    expect(rulesForCustomers(rules({ minNoticeHours: 2, windowDays: 1 }))[0]).toBe(
      'Book at least 2 hours ahead, up to 1 day.',
    )
    expect(rulesForCustomers(rules({}), 'te')).toEqual([
      te('slots.rule.notice', { count: 2, days: 14 }),
      te('slots.rule.expiry', { count: 3 }),
      te('slots.rule.cancelCutoff', { count: 4 }),
    ])
    expect(rulesForCustomers(rules({ minNoticeHours: 1, windowDays: 1 }), 'te')[0]).toBe(
      te('slots.rule.noticeOneDay', { count: 1, days: 1 }),
    )
    expect(te('slots.rule.notice', { count: 1, days: 14 })).not.toBe(
      te('slots.rule.notice', { count: 2, days: 14 }).replace('2', '1'),
    )
    expect(
      rulesForCustomers(rules({ minNoticeHours: 0, windowDays: 1, cancelCutoffHours: 0 }), 'te'),
    ).toEqual([
      te('slots.rule.window', { count: 1 }),
      te('slots.rule.expiry', { count: 3 }),
      te('slots.rule.cancelAnyTime'),
    ])
  })
})

// ── A message already on screen follows a language switch ───────────────────────────────────────────
function SwitchToEnglish() {
  const { setLanguage } = useI18n()
  return (
    <button
      type="button"
      onClick={() => {
        setLanguage('en')
      }}
    >
      switch
    </button>
  )
}

describe('LNG-002: messages shown before a language switch', () => {
  it('AC-3: a validation message on Your details changes language when she switches', async () => {
    const auth = fakeAuth()
    auth.emit(null)
    const store: CustomerStore = {
      saveDetails: vi.fn(() => Promise.resolve()),
      loadDetails: vi.fn(() => Promise.resolve(null)),
    }
    const router = createMemoryRouter([{ path: '/book/details', element: <BookDetails /> }], {
      initialEntries: ['/book/details'],
    })
    renderInLanguage(
      'te',
      <AuthBackendContext.Provider value={auth}>
        <CustomerStoreContext.Provider value={store}>
          <SwitchToEnglish />
          <RouterProvider router={router} />
        </CustomerStoreContext.Provider>
      </AuthBackendContext.Provider>,
    )
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText(te('details.phone.field')), '12345')
    await user.click(screen.getByRole('button', { name: te('details.submit') }))
    expect(await screen.findByText(te('details.phone.invalid'))).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'switch' }))
    expect(await screen.findByText('Enter a 10-digit mobile number.')).toBeInTheDocument()
    expect(screen.getByText('Enter your name.')).toBeInTheDocument()
  })

  it('AC-3: a menu notice changes language when she switches', async () => {
    const router = createMemoryRouter([{ path: '/menu', element: <MenuPage /> }], {
      initialEntries: ['/menu'],
    })
    renderInLanguage(
      'te',
      <MenuStoreContext.Provider value={menuStore()}>
        <SwitchToEnglish />
        <RouterProvider router={router} />
      </MenuStoreContext.Provider>,
    )
    const user = userEvent.setup()
    for (const name of ['Eyebrow threading', 'Upper lip', 'Chin', 'Forehead', 'Fruit facial'])
      await user.click(await screen.findByRole('button', { name: new RegExp(`^${name}`) }))
    expect(screen.getByRole('status')).toHaveTextContent(te('menu.limitReached', { max: fmt.number(4) }))
    await user.click(screen.getByRole('button', { name: 'switch' }))
    expect(screen.getByRole('status')).toHaveTextContent(
      'You can book up to 4 items at a time. For more, make a second booking.',
    )
  })

  it('V-2: an item gone from the menu is reported in a whole sentence of its own, not a stand-in phrase', async () => {
    writeSelection({ services: ['thread', 'gone'], packages: [] })
    const store = menuStore({ ...MENU, services: MENU.services.filter((s) => s.id !== 'thread') })
    showMenu('te', store)
    const status = await screen.findByRole('status')
    await waitFor(() => {
      expect(status).toHaveTextContent(te('menu.droppedUnnamed', { count: 2 }))
    })
  })
})
