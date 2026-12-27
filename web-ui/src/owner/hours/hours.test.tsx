import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../../app/routes'
import { AuthBackendContext } from '../../auth/backend'
import type { Break, WeekHours } from '../../booking/slots'
import { axeViolations } from '../../test/axe'
import { signedInOwner } from '../../test/fakeAuth'
import { HoursStoreContext, type HoursStore } from './hoursStore'

function memoryStore() {
  let hours: WeekHours = {
    mon: { open: '10:00', close: '20:00' },
    tue: null,
    wed: { open: '10:00', close: '20:00' },
    thu: { open: '10:00', close: '20:00' },
    fri: { open: '10:00', close: '20:00' },
    sat: { open: '09:00', close: '21:00' },
    sun: { open: '09:00', close: '14:00' },
  }
  let listener: ((h: WeekHours) => void) | undefined
  let breaks: Break[] = [{ start: '13:30', end: '14:30' }]
  let breaksListener: ((b: Break[]) => void) | undefined
  const store: HoursStore = {
    watch: vi.fn((cb: (h: WeekHours) => void) => {
      listener = cb
      cb(hours)
      return () => {
        listener = undefined
      }
    }),
    saveWeek: vi.fn((week: WeekHours) => {
      hours = week
      listener?.(hours)
      return Promise.resolve()
    }),
    watchBreaks: vi.fn((cb: (b: Break[]) => void) => {
      breaksListener = cb
      cb(breaks)
      return () => {
        breaksListener = undefined
      }
    }),
    saveBreaks: vi.fn((next: Break[]) => {
      breaks = next
      breaksListener?.(breaks)
      return Promise.resolve()
    }),
  }
  return store
}

function setup(store: HoursStore = memoryStore()) {
  const router = createMemoryRouter(routes, { initialEntries: ['/owner/settings/hours'] })
  render(
    <AuthBackendContext.Provider value={signedInOwner()}>
      <HoursStoreContext.Provider value={store}>
        <RouterProvider router={router} />
      </HoursStoreContext.Provider>
    </AuthBackendContext.Provider>,
  )
  return store
}

const card = (day: string) =>
  screen.getByRole('heading', { name: day, level: 2 }).closest('li') as HTMLElement

describe('weekly hours', () => {
  it('AC-1: Tuesday 10:00–20:00 and Monday closed → no slots on Mondays or outside those hours on Tuesdays', async () => {
    const store = setup()
    expect(await screen.findByRole('heading', { name: 'Hours & days off', level: 1 })).toBeInTheDocument()
    expect(within(card('Monday')).getByText('10:00–20:00')).toBeInTheDocument()
    expect(within(card('Tuesday')).getByText('Closed')).toBeInTheDocument()
    expect(await axeViolations(document.body, { page: true })).toEqual([])
    const user = userEvent.setup()

    // Monday closed
    await user.click(within(card('Monday')).getByRole('button', { name: 'Edit Monday' }))
    await user.click(screen.getByRole('switch', { name: 'Open on Monday' }))
    await user.click(screen.getByRole('button', { name: 'Save Monday' }))
    // The whole week is written each time, so missing or broken saved hours are repaired, never stuck.
    expect(store.saveWeek).toHaveBeenLastCalledWith(
      expect.objectContaining({ mon: null, wed: { open: '10:00', close: '20:00' } }),
    )
    expect(Object.keys(vi.mocked(store.saveWeek).mock.calls[0][0]).sort()).toEqual([
      'fri',
      'mon',
      'sat',
      'sun',
      'thu',
      'tue',
      'wed',
    ])
    await waitFor(() => {
      expect(within(card('Monday')).getByText('Closed')).toBeInTheDocument()
    })

    // Tuesday 10:00–20:00
    await user.click(within(card('Tuesday')).getByRole('button', { name: 'Edit Tuesday' }))
    await user.click(screen.getByRole('switch', { name: 'Open on Tuesday' }))
    await user.clear(screen.getByLabelText('Opens'))
    await user.type(screen.getByLabelText('Opens'), '10:00')
    await user.clear(screen.getByLabelText('Closes'))
    await user.type(screen.getByLabelText('Closes'), '20:00')
    await user.click(screen.getByRole('button', { name: 'Save Tuesday' }))
    expect(store.saveWeek).toHaveBeenLastCalledWith(
      expect.objectContaining({ mon: null, tue: { open: '10:00', close: '20:00' } }),
    )
    await waitFor(() => {
      expect(within(card('Tuesday')).getByText('10:00–20:00')).toBeInTheDocument()
    })
    expect(screen.getByRole('status')).toHaveTextContent('Tuesday: 10:00–20:00.')
  })

  it('AC-1: closing must be after opening, and nothing is saved until it is', async () => {
    const store = setup()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Edit Wednesday' }))
    await user.clear(screen.getByLabelText('Closes'))
    await user.type(screen.getByLabelText('Closes'), '09:00')
    await user.click(screen.getByRole('button', { name: 'Save Wednesday' }))
    expect(screen.getByLabelText('Closes')).toHaveAccessibleDescription(
      'Closing time must be after opening time.',
    )
    expect(store.saveWeek).not.toHaveBeenCalled()
  })

  it('AC-1: a bad opening time is reported on Opens; Edit moves focus in and Save returns it to that day', async () => {
    const store = setup()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Edit Thursday' }))
    expect(screen.getByRole('switch', { name: 'Open on Thursday' })).toHaveFocus()
    await user.clear(screen.getByLabelText('Opens'))
    await user.click(screen.getByRole('button', { name: 'Save Thursday' }))
    expect(screen.getByLabelText('Opens')).toHaveAccessibleDescription('Enter a time like 10:00.')
    expect(screen.getByLabelText('Closes')).not.toHaveAttribute('aria-invalid')
    expect(store.saveWeek).not.toHaveBeenCalled()
    await user.type(screen.getByLabelText('Opens'), '11:00')
    await user.click(screen.getByRole('button', { name: 'Save Thursday' }))
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Edit Thursday' })).toHaveFocus()
    })
  })

  it('a refused save is reported', async () => {
    const store = memoryStore()
    store.saveWeek = vi.fn(() => Promise.reject(new Error('denied')))
    setup(store)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Edit Friday' }))
    await user.click(screen.getByRole('switch', { name: 'Open on Friday' }))
    await user.click(screen.getByRole('button', { name: 'Save Friday' }))
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't save Friday. Try again.")
  })

  it('AC-1: a break from 14:00 to 15:00 → no booking can overlap that hour', async () => {
    const store = setup()
    const breakCard = await screen.findByRole('region', { name: 'Daily break' })
    expect(within(breakCard).getByText('13:30–14:30')).toBeInTheDocument()
    const user = userEvent.setup()
    await user.click(within(breakCard).getByRole('button', { name: 'Edit break' }))
    expect(screen.getByRole('switch', { name: 'Daily break' })).toHaveFocus()
    await user.clear(screen.getByLabelText('Starts'))
    await user.type(screen.getByLabelText('Starts'), '14:00')
    await user.clear(screen.getByLabelText('Ends'))
    await user.type(screen.getByLabelText('Ends'), '15:00')
    await user.click(screen.getByRole('button', { name: 'Save break' }))
    expect(store.saveBreaks).toHaveBeenLastCalledWith([{ start: '14:00', end: '15:00' }])
    await waitFor(() => {
      expect(within(breakCard).getByText('14:00–15:00')).toBeInTheDocument()
    })
    expect(screen.getByRole('status')).toHaveTextContent('Break: 14:00–15:00.')
    expect(screen.getByRole('button', { name: 'Edit break' })).toHaveFocus()
    expect(await axeViolations(document.body, { page: true })).toEqual([])

    // Turning the break off saves no break.
    await user.click(screen.getByRole('button', { name: 'Edit break' }))
    await user.click(screen.getByRole('switch', { name: 'Daily break' }))
    await user.click(screen.getByRole('button', { name: 'Save break' }))
    expect(store.saveBreaks).toHaveBeenLastCalledWith([])
    await waitFor(() => {
      expect(within(breakCard).getByText('No break')).toBeInTheDocument()
    })
  })

  it('AC-1: the break must end after it starts, and nothing is saved until it does', async () => {
    const store = setup()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Edit break' }))
    await user.clear(screen.getByLabelText('Ends'))
    await user.type(screen.getByLabelText('Ends'), '13:00')
    await user.click(screen.getByRole('button', { name: 'Save break' }))
    expect(screen.getByLabelText('Ends')).toHaveAccessibleDescription('The break must end after it starts.')
    await user.clear(screen.getByLabelText('Starts'))
    await user.click(screen.getByRole('button', { name: 'Save break' }))
    expect(screen.getByLabelText('Starts')).toHaveAccessibleDescription('Enter a time like 14:00.')
    expect(store.saveBreaks).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByRole('button', { name: 'Edit break' })).toHaveFocus()
  })

  it('a refused break save is reported', async () => {
    const store = memoryStore()
    store.saveBreaks = vi.fn(() => Promise.reject(new Error('denied')))
    setup(store)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Edit break' }))
    await user.click(screen.getByRole('button', { name: 'Save break' }))
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't save the break. Try again.")
  })

  it("a day's refusal stays on screen when the break is saved", async () => {
    const store = memoryStore()
    store.saveWeek = vi.fn(() => Promise.reject(new Error('denied')))
    setup(store)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Edit Friday' }))
    await user.click(screen.getByRole('button', { name: 'Save Friday' }))
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't save Friday. Try again.")
    await user.click(screen.getByRole('button', { name: 'Edit break' }))
    await user.click(screen.getByRole('button', { name: 'Save break' }))
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't save Friday. Try again.")
  })

  it('Settings links to Hours & days off', async () => {
    const router = createMemoryRouter(routes, { initialEntries: ['/owner/settings'] })
    render(
      <AuthBackendContext.Provider value={signedInOwner()}>
        <HoursStoreContext.Provider value={memoryStore()}>
          <RouterProvider router={router} />
        </HoursStoreContext.Provider>
      </AuthBackendContext.Provider>,
    )
    await userEvent.setup().click(await screen.findByRole('link', { name: /Hours & days off/ }))
    expect(await screen.findByRole('heading', { name: 'Hours & days off', level: 1 })).toBeInTheDocument()
  })

  it('AC-1: the Hours screen opens Days off to block dates', async () => {
    setup()
    expect(
      await screen.findByRole('link', { name: 'Block dates (holiday, wedding season)' }),
    ).toHaveAttribute('href', '/owner/settings/days-off')
  })
})

describe('offline: hours from the phone cache are not an answer (CX-013)', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
  })
  const CLOSED = Object.fromEntries(
    ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d) => [d, null]),
  ) as WeekHours

  it('offline: a settings document missing from the cache does not show every day closed', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const store = memoryStore()
    let hoursCb: ((h: WeekHours, meta?: { fromCache: boolean }) => void) | undefined
    let breaksCb: ((b: Break[], meta?: { fromCache: boolean }) => void) | undefined
    store.watch = vi.fn((cb: (h: WeekHours, meta?: { fromCache: boolean }) => void) => {
      hoursCb = cb
      cb(CLOSED, { fromCache: true })
      return () => undefined
    })
    store.watchBreaks = vi.fn((cb: (b: Break[], meta?: { fromCache: boolean }) => void) => {
      breaksCb = cb
      cb([], { fromCache: true })
      return () => undefined
    })
    setup(store)
    expect(await screen.findByText("Couldn't load the hours.")).toBeInTheDocument()
    act(() => {
      hoursCb?.({ ...CLOSED, mon: { open: '10:00', close: '20:00' } }, { fromCache: false })
      breaksCb?.([], { fromCache: false })
    })
    expect(await screen.findByText(/10:00/)).toBeInTheDocument()
    expect(screen.queryByText("Couldn't load the hours.")).not.toBeInTheDocument()
  })
})
