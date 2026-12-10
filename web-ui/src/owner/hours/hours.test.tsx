import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { routes } from '../../app/routes'
import { AuthBackendContext } from '../../auth/backend'
import type { WeekHours } from '../../booking/slots'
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
})
