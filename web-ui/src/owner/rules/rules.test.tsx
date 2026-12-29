import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../../app/routes'
import { AuthBackendContext } from '../../auth/backend'
import { axeViolations } from '../../test/axe'
import { signedInOwner } from '../../test/fakeAuth'
import type { Service } from '../services/serviceStore'
import type { AnswerMeta } from '../../firebase/serverAnswer'
import { RulesStoreContext, type BookingRules, type RulesData, type RulesStore } from './rulesStore'

const svc = (id: string, name: string, minutes: number): Service => ({
  id,
  name,
  minutes,
  price: 100,
  visible: true,
  categoryId: 'c1',
  order: 1,
})

function memoryStore(
  rules: BookingRules = {
    windowDays: 14,
    minNoticeHours: 2,
    slotStepMinutes: 15,
    requestExpiryHours: 4,
    cancelCutoffHours: 3,
  },
) {
  let data: RulesData = {
    rules,
    capacity: 1,
    services: [svc('s1', 'Upper lip', 15), svc('s2', 'Fruit facial', 60), svc('s3', 'Full legs', 45)],
    saved: true,
  }
  let listener: ((d: RulesData, meta?: AnswerMeta) => void) | undefined
  const store: RulesStore = {
    watch: vi.fn((cb: (d: RulesData, meta?: AnswerMeta) => void) => {
      listener = cb
      cb(data, { fromCache: false })
      return () => {
        listener = undefined
      }
    }),
    saveCapacity: vi.fn((n: number) => {
      data = { ...data, capacity: n }
      listener?.(data, { fromCache: false })
      return Promise.resolve()
    }),
    save: vi.fn((change: Partial<BookingRules>) => {
      data = { ...data, rules: { ...data.rules, ...change } }
      listener?.(data, { fromCache: false })
      return Promise.resolve()
    }),
  }
  return store
}

function setup(store: RulesStore = memoryStore(), path = '/owner/settings/rules') {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(
    <AuthBackendContext.Provider value={signedInOwner()}>
      <RulesStoreContext.Provider value={store}>
        <RouterProvider router={router} />
      </RulesStoreContext.Provider>
    </AuthBackendContext.Provider>,
  )
  return store
}

const card = (title: string) =>
  screen.getByRole('heading', { name: title, level: 2 }).closest('li') as HTMLElement

describe('booking window', () => {
  it('AC-1: a window of 30 days and notice of 2 hours → nothing earlier than 2 hours from now or later than 30 days ahead is offered', async () => {
    const store = setup()
    expect(await screen.findByRole('heading', { name: 'Booking rules', level: 1 })).toBeInTheDocument()
    expect(within(card('Book up to')).getByText('14 days ahead')).toBeInTheDocument()
    expect(within(card('Minimum notice')).getByText('2 hours')).toBeInTheDocument()
    expect(within(card('Start times every')).getByText('15 minutes')).toBeInTheDocument()
    expect(await axeViolations(document.body, { page: true })).toEqual([])
    const user = userEvent.setup()

    await user.click(screen.getByRole('button', { name: 'Change book up to' }))
    expect(screen.getByLabelText('Days ahead')).toHaveFocus()
    await user.clear(screen.getByLabelText('Days ahead'))
    await user.type(screen.getByLabelText('Days ahead'), '30')
    await user.click(screen.getByRole('button', { name: 'Save book up to' }))
    // Only the rule she changed is written, so a value from the phone's cache never overwrites another (audit 1).
    expect(store.save).toHaveBeenLastCalledWith({ windowDays: 30 })
    await waitFor(() => {
      expect(within(card('Book up to')).getByText('30 days ahead')).toBeInTheDocument()
    })
    expect(screen.getByRole('status')).toHaveTextContent('Customers can book up to 30 days ahead.')
    expect(screen.getByRole('button', { name: 'Change book up to' })).toHaveFocus()

    await user.click(screen.getByRole('button', { name: 'Change minimum notice' }))
    await user.clear(screen.getByLabelText('Hours of notice'))
    await user.type(screen.getByLabelText('Hours of notice'), '0')
    await user.click(screen.getByRole('button', { name: 'Save minimum notice' }))
    expect(store.save).toHaveBeenLastCalledWith({ minNoticeHours: 0 })
    await waitFor(() => {
      expect(within(card('Minimum notice')).getByText('No notice needed')).toBeInTheDocument()
    })
  })

  it('AC-1: the days and hours must be whole numbers in range, and nothing is saved until they are', async () => {
    const store = setup()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Change book up to' }))
    await user.clear(screen.getByLabelText('Days ahead'))
    await user.type(screen.getByLabelText('Days ahead'), '0')
    await user.click(screen.getByRole('button', { name: 'Save book up to' }))
    expect(screen.getByLabelText('Days ahead')).toHaveAccessibleDescription(
      'Enter a whole number of days from 1 to 60.',
    )
    await user.clear(screen.getByLabelText('Days ahead'))
    // 60 days is the most customers are ever offered (availability.ts), so she cannot set more (audit 12).
    await user.type(screen.getByLabelText('Days ahead'), '61')
    await user.click(screen.getByRole('button', { name: 'Save book up to' }))
    expect(screen.getByLabelText('Days ahead')).toHaveAccessibleDescription(
      'Enter a whole number of days from 1 to 60.',
    )
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByRole('button', { name: 'Change book up to' })).toHaveFocus()
    await user.click(screen.getByRole('button', { name: 'Change minimum notice' }))
    await user.clear(screen.getByLabelText('Hours of notice'))
    await user.type(screen.getByLabelText('Hours of notice'), '1.5')
    await user.click(screen.getByRole('button', { name: 'Save minimum notice' }))
    expect(screen.getByLabelText('Hours of notice')).toHaveAccessibleDescription(
      'Enter a whole number of hours from 0 to 72.',
    )
    expect(store.save).not.toHaveBeenCalled()
  })

  it('AC-1: changing the slot step lists the services that no longer fit, without blocking anything', async () => {
    const store = setup()
    const user = userEvent.setup()
    expect(await screen.findByRole('heading', { name: 'Booking rules', level: 1 })).toBeInTheDocument()
    expect(screen.queryByText(/don.t fit/)).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Change start times every' }))
    await user.selectOptions(screen.getByLabelText('Minutes between start times'), '30')
    await user.click(screen.getByRole('button', { name: 'Save start times every' }))
    expect(store.save).toHaveBeenLastCalledWith({ slotStepMinutes: 30 })
    await waitFor(() => {
      expect(card('Start times every')).toHaveTextContent(
        "These don't fit 30-minute steps: Upper lip (15 min), Full legs (45 min). Change their durations in Services.",
      )
    })
    expect(within(card('Start times every')).getByRole('link', { name: 'Services' })).toHaveAttribute(
      'href',
      '/owner/settings/services',
    )
  })

  it('AC-1: an expiry of 3 hours and a cancellation cutoff of 4 hours → new requests and cancellations follow them, and customers see the rules before booking', async () => {
    const store = setup()
    expect(await screen.findByRole('heading', { name: 'Booking rules', level: 1 })).toBeInTheDocument()
    expect(within(card('Answer requests within')).getByText('4 hours, then auto-decline')).toBeInTheDocument()
    expect(within(card('Customers can cancel until')).getByText('3 hours before')).toBeInTheDocument()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Change answer requests within' }))
    expect(screen.getByLabelText('Hours to answer')).toHaveFocus()
    await user.clear(screen.getByLabelText('Hours to answer'))
    await user.type(screen.getByLabelText('Hours to answer'), '3')
    await user.click(screen.getByRole('button', { name: 'Save answer requests within' }))
    expect(store.save).toHaveBeenLastCalledWith({ requestExpiryHours: 3 })
    expect(screen.getByRole('status')).toHaveTextContent('Requests not answered within 3 hours are declined.')
    await user.click(screen.getByRole('button', { name: 'Change customers can cancel until' }))
    await user.clear(screen.getByLabelText('Hours before'))
    await user.type(screen.getByLabelText('Hours before'), '4')
    await user.click(screen.getByRole('button', { name: 'Save customers can cancel until' }))
    expect(store.save).toHaveBeenLastCalledWith({ cancelCutoffHours: 4 })
    await waitFor(() => {
      expect(within(card('Customers can cancel until')).getByText('4 hours before')).toBeInTheDocument()
    })
    expect(within(card('Answer requests within')).getByText('3 hours, then auto-decline')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Customers can cancel up to 4 hours before.')
  })

  it('AC-1: expiry is 1–72 hours and the cut-off 0–72 hours', async () => {
    const store = setup()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Change answer requests within' }))
    await user.clear(screen.getByLabelText('Hours to answer'))
    await user.type(screen.getByLabelText('Hours to answer'), '0')
    await user.click(screen.getByRole('button', { name: 'Save answer requests within' }))
    expect(screen.getByLabelText('Hours to answer')).toHaveAccessibleDescription(
      'Enter a whole number of hours from 1 to 72.',
    )
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await user.click(screen.getByRole('button', { name: 'Change customers can cancel until' }))
    await user.clear(screen.getByLabelText('Hours before'))
    await user.type(screen.getByLabelText('Hours before'), '73')
    await user.click(screen.getByRole('button', { name: 'Save customers can cancel until' }))
    expect(screen.getByLabelText('Hours before')).toHaveAccessibleDescription(
      'Enter a whole number of hours from 0 to 72.',
    )
    expect(store.save).not.toHaveBeenCalled()
    await user.clear(screen.getByLabelText('Hours before'))
    await user.type(screen.getByLabelText('Hours before'), '0')
    await user.click(screen.getByRole('button', { name: 'Save customers can cancel until' }))
    await waitFor(() => {
      expect(within(card('Customers can cancel until')).getByText('Any time before')).toBeInTheDocument()
    })
  })

  it('a refused save is reported; a load failure can be retried', async () => {
    const store = memoryStore()
    store.save = vi.fn(() => Promise.reject(new Error('denied')))
    let calls = 0
    const ok = store.watch
    store.watch = vi.fn((cb: (d: RulesData) => void, onError: () => void) => {
      calls += 1
      if (calls === 1) {
        onError()
        return () => undefined
      }
      return ok(cb, onError)
    })
    setup(store)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Try again' }))
    await user.click(await screen.findByRole('button', { name: 'Change book up to' }))
    await user.click(screen.getByRole('button', { name: 'Save book up to' }))
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't save the booking rules. Try again.")
  })

  it('Settings links to Booking rules', async () => {
    setup(memoryStore(), '/owner/settings')
    await userEvent.setup().click(await screen.findByRole('link', { name: /Booking rules/ }))
    expect(await screen.findByRole('heading', { name: 'Booking rules', level: 1 })).toBeInTheDocument()
  })
})

describe('customers at the same time (BKG-014)', () => {
  it('AC-2: the owner sets capacity 2 (a whole number from 1 to 20), saving only the capacity', async () => {
    const store = setup()
    const user = userEvent.setup()
    expect(
      await screen.findByRole('heading', { name: 'Customers at the same time', level: 2 }),
    ).toBeInTheDocument()
    expect(within(card('Customers at the same time')).getByText('One at a time')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Change customers at the same time' }))
    for (const bad of ['0', '21', '1.5']) {
      await user.clear(screen.getByLabelText('Customers at once'))
      await user.type(screen.getByLabelText('Customers at once'), bad)
      await user.click(screen.getByRole('button', { name: 'Save customers at the same time' }))
      expect(screen.getByLabelText('Customers at once')).toHaveAccessibleDescription(
        'Enter a whole number from 1 to 20.',
      )
    }
    expect(store.saveCapacity).not.toHaveBeenCalled()
    await user.clear(screen.getByLabelText('Customers at once'))
    await user.type(screen.getByLabelText('Customers at once'), '2')
    await user.click(screen.getByRole('button', { name: 'Save customers at the same time' }))
    expect(store.saveCapacity).toHaveBeenCalledWith(2)
    expect(store.save).not.toHaveBeenCalled()
    expect(await screen.findByText('Up to 2 customers at the same time.')).toBeInTheDocument()
    expect(within(card('Customers at the same time')).getByText('Up to 2 at once')).toBeInTheDocument()
    expect(await axeViolations(document.body, { page: true })).toEqual([])
  })

  it('V-1: the owner is told that lowering capacity never cancels existing bookings', async () => {
    setup()
    expect(
      await screen.findByText(
        'Lowering it never cancels bookings already made; it only affects new requests.',
      ),
    ).toBeInTheDocument()
  })
})

describe('offline: the booking rules are never guessed (audit 2026-12-29, finding 1)', () => {
  const real: BookingRules = {
    windowDays: 30,
    minNoticeHours: 6,
    slotStepMinutes: 30,
    requestExpiryHours: 8,
    cancelCutoffHours: 12,
  }
  /** A store whose first answer is from the phone's cache; `server()` then sends the server's answer. */
  function cachedStore(cached: RulesData) {
    const store = memoryStore(real)
    let listener: ((d: RulesData, meta?: AnswerMeta) => void) | undefined
    store.watch = vi.fn((cb: (d: RulesData, meta?: AnswerMeta) => void) => {
      listener = cb
      cb(cached, { fromCache: true })
      return () => {
        listener = undefined
      }
    })
    const server = () => {
      listener?.({ ...cached, rules: real, saved: true }, { fromCache: false })
    }
    return { store, server }
  }
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })
  const defaults: RulesData = {
    rules: {
      windowDays: 14,
      minNoticeHours: 2,
      slotStepMinutes: 15,
      requestExpiryHours: 4,
      cancelCutoffHours: 3,
    },
    capacity: 1,
    services: [],
    saved: false,
  }

  it('offline with nothing kept on this phone: says it could not load, never shows the defaults or lets her save them', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const { store, server } = cachedStore(defaults)
    setup(store)
    expect(await screen.findByText("Couldn't load the booking rules.")).toBeInTheDocument()
    expect(screen.queryByText('14 days ahead')).toBeNull()
    expect(screen.queryByRole('button', { name: /^Change / })).toBeNull()
    server()
    expect(await screen.findByText('30 days ahead')).toBeInTheDocument()
    expect(screen.queryByText("Couldn't load the booking rules.")).toBeNull()
  })

  it('online but the server has not answered yet: keeps loading, never shows the defaults', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
    const { store, server } = cachedStore(defaults)
    setup(store)
    await waitFor(() => {
      expect(store.watch).toHaveBeenCalled()
    })
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument()
    expect(screen.queryByText('14 days ahead')).toBeNull()
    server()
    expect(await screen.findByText('30 days ahead')).toBeInTheDocument()
  })

  it('online with no answer from the server: after 10 seconds, says it could not load (never the defaults)', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { store, server } = cachedStore(defaults)
    setup(store)
    await waitFor(() => {
      expect(store.watch).toHaveBeenCalled()
    })
    act(() => {
      vi.advanceTimersByTime(9_000)
    })
    expect(screen.queryByText("Couldn't load the booking rules.")).toBeNull()
    act(() => {
      vi.advanceTimersByTime(1_500)
    })
    expect(await screen.findByText("Couldn't load the booking rules.")).toBeInTheDocument()
    expect(screen.queryByText('14 days ahead')).toBeNull()
    server()
    expect(await screen.findByText('30 days ahead')).toBeInTheDocument()
  })

  it('saved rules kept on this phone show offline, and saving one rule writes only that rule', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const { store } = cachedStore({ ...defaults, rules: real, saved: true })
    setup(store)
    const user = userEvent.setup()
    expect(await screen.findByText('30 days ahead')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Change minimum notice' }))
    await user.clear(screen.getByLabelText('Hours of notice'))
    await user.type(screen.getByLabelText('Hours of notice'), '5')
    await user.click(screen.getByRole('button', { name: 'Save minimum notice' }))
    expect(store.save).toHaveBeenCalledTimes(1)
    expect(store.save).toHaveBeenLastCalledWith({ minNoticeHours: 5 })
  })
})
