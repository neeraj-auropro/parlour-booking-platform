import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../app/routes'
import { axeViolations } from '../test/axe'
import type { Held, ParlourSettings } from './availability'
import { readSlot, SlotStoreContext, type SlotData, type SlotStore } from './slotStore'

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
const DATA: SlotData = {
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

// "Now" is Monday 14 Dec 2026, 20:00 in India: the strip shows Mon 14 (no times left) … Thu 17.
const NOW = new Date('2026-12-14T14:30:00Z')

function memoryStore(held: Record<string, Held> = {}) {
  const listeners = new Map<string, (h: Held) => void>()
  const store: SlotStore & { hold: (date: string, h: Held) => void } = {
    now: () => NOW,
    watch: vi.fn((cb: (d: SlotData) => void) => {
      cb(DATA)
      return () => undefined
    }),
    watchHeld: vi.fn((date: string, cb: (h: Held) => void) => {
      listeners.set(date, cb)
      cb(held[date] ?? {})
      return () => {
        listeners.delete(date)
      }
    }),
    hold: (date, h) => {
      listeners.get(date)?.(h)
    },
  }
  return store
}

function setup(store: SlotStore = memoryStore()) {
  const router = createMemoryRouter(routes, { initialEntries: ['/book/slots'] })
  render(
    <SlotStoreContext.Provider value={store}>
      <RouterProvider router={router} />
    </SlotStoreContext.Provider>,
  )
  return router
}

const days = () => screen.getByRole('group', { name: 'Day' })
const free = () => screen.getByRole('group', { name: 'Free times' })

beforeEach(() => {
  sessionStorage.clear()
  sessionStorage.setItem('parlour.selection', JSON.stringify({ services: ['facial'], packages: [] }))
})

describe('pick a time', () => {
  it('AC-1: only start times where the whole duration fits are shown, and full times appear greyed out', async () => {
    const router = setup(memoryStore({ '2026-12-16': { a: { start: '10:30', minutes: 30 } } }))
    expect(await screen.findByRole('heading', { name: 'Pick a time', level: 1 })).toBeInTheDocument()
    // Tuesday is closed; today has no times left, so Wednesday is chosen first.
    expect(within(days()).getByRole('button', { name: 'Tue 15 Dec, closed' })).toBeInTheDocument()
    expect(within(days()).getByRole('button', { name: 'Wed 16 Dec' })).toHaveAttribute('aria-pressed', 'true')
    // Wednesday 10:00–12:00, 60-minute facial, every 30 min: 10:00, 10:30, 11:00; a hold at 10:30 fills two.
    await waitFor(() => {
      expect(
        within(free())
          .getAllByRole('button')
          .map((b) => b.getAttribute('aria-label') ?? b.textContent),
      ).toEqual(['10:00 AM full', '10:30 AM full', '11:00 AM'])
    })
    expect(within(free()).getByRole('button', { name: '10:00 AM full' })).toBeDisabled()
    expect(
      screen.getByText('Times fit 1 hr of services. Book any time up to 3 days ahead.'),
    ).toBeInTheDocument()
    expect(await axeViolations(document.body, { page: true })).toEqual([])

    const user = userEvent.setup()
    await user.click(within(free()).getByRole('button', { name: '11:00 AM' }))
    const bar = screen.getByRole('region', { name: 'Your time' })
    expect(bar).toHaveTextContent('11:00 AM')
    expect(bar).toHaveTextContent('Wed 16 Dec')
    expect(readSlot()).toEqual({ date: '2026-12-16', time: '11:00' })
    await user.click(within(bar).getByRole('link', { name: 'Continue' }))
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/book/details')
    })
  })

  it('AC-2: a slot that becomes full greys out without a refresh', async () => {
    const store = memoryStore()
    setup(store)
    const user = userEvent.setup()
    await user.click(
      await within(await screen.findByRole('group', { name: 'Free times' })).findByRole('button', {
        name: '11:00 AM',
      }),
    )
    // Another customer takes 11:30 while she is looking.
    act(() => {
      store.hold('2026-12-16', { other: { start: '11:30', minutes: 30 } })
    })
    await waitFor(() => {
      expect(within(free()).getByRole('button', { name: '11:00 AM full' })).toBeDisabled()
    })
    expect(screen.getByRole('status')).toHaveTextContent('11:00 AM was just taken. Please pick another time.')
    expect(
      within(screen.getByRole('region', { name: 'Your time' })).getByRole('link', { name: 'Continue' }),
    ).toHaveAttribute('aria-disabled', 'true')
    expect(
      within(screen.getByRole('region', { name: 'Your time' })).getByText('No time chosen'),
    ).toBeInTheDocument()
  })

  it('AC-1: another day shows its own times; a fully booked day says so', async () => {
    setup(memoryStore({ '2026-12-16': { a: { start: '10:00', minutes: 120 } } }))
    expect(await screen.findByText('Fully booked this day')).toBeInTheDocument()
    await userEvent.setup().click(within(days()).getByRole('button', { name: 'Thu 17 Dec' }))
    expect(within(free()).getByRole('button', { name: '7:00 PM' })).toBeEnabled()
  })

  it('AC-1: a closed day can be opened to read why it is closed', async () => {
    setup()
    await userEvent.setup().click(
      await within(await screen.findByRole('group', { name: 'Day' })).findByRole('button', {
        name: 'Tue 15 Dec, closed',
      }),
    )
    expect(screen.getByText('Closed on Tuesdays')).toBeInTheDocument()
  })

  it('AC-2: a time chosen earlier that is no longer valid is not offered to continue with', async () => {
    // Chosen before the owner closed that hour (12:00 is after Wednesday's new closing time).
    sessionStorage.setItem('parlour.slot', JSON.stringify({ date: '2026-12-16', time: '12:00' }))
    setup()
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(
        '12:00 PM on Wed 16 Dec is no longer available. Please pick another time.',
      )
    })
    const bar = screen.getByRole('region', { name: 'Your time' })
    expect(within(bar).getByText('No time chosen')).toBeInTheDocument()
    expect(within(bar).getByRole('link', { name: 'Continue' })).toHaveAttribute('aria-disabled', 'true')
  })

  it('AC-2: her chosen day filling up is noticed while she looks at another day', async () => {
    const store = memoryStore()
    setup(store)
    const user = userEvent.setup()
    await user.click(
      await within(await screen.findByRole('group', { name: 'Free times' })).findByRole('button', {
        name: '11:00 AM',
      }),
    )
    await user.click(within(days()).getByRole('button', { name: 'Thu 17 Dec' }))
    act(() => {
      store.hold('2026-12-16', { other: { start: '11:00', minutes: 30 } })
    })
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('11:00 AM was just taken.')
    })
  })

  it('AC-2: Continue waits until her chosen time has been checked against current holds', async () => {
    sessionStorage.setItem('parlour.slot', JSON.stringify({ date: '2026-12-16', time: '11:00' }))
    const store = memoryStore()
    vi.mocked(store.watchHeld).mockImplementation(() => () => undefined) // holds not loaded yet
    setup(store)
    const bar = await screen.findByRole('region', { name: 'Your time' })
    expect(bar).toHaveTextContent('11:00 AM')
    expect(within(bar).getByRole('link', { name: 'Continue' })).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByLabelText('Checking free times')).toBeInTheDocument()
  })

  it('asks for a service first when nothing is picked', async () => {
    sessionStorage.clear()
    setup()
    expect(await screen.findByText('Pick a service first')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'See services' })).toHaveAttribute('href', '/menu')
  })

  it('a load failure can be retried', async () => {
    const store = memoryStore()
    let calls = 0
    vi.mocked(store.watch).mockImplementation((cb, onError) => {
      if (calls++ === 0) onError()
      else cb(DATA)
      return () => undefined
    })
    setup(store)
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('group', { name: 'Free times' })).toBeInTheDocument()
  })
})
