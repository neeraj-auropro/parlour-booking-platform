import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../../app/routes'
import { AuthBackendContext } from '../../auth/backend'
import type { Offer } from '../../home/offers'
import { axeViolations } from '../../test/axe'
import { signedInOwner } from '../../test/fakeAuth'
import type { AnswerMeta } from '../../firebase/serverAnswer'
import { OfferStoreContext, type OfferStore } from './offerStore'

// Sunday 27 Dec 2026, 10:00 in the parlour.
const NOW = new Date('2026-12-27T10:00:00+05:30')
const offer = (id: string, title: string, endsAt: string): Offer => ({ id, title, endsAt: new Date(endsAt) })

function memoryStore(start: Offer[] = []) {
  let offers = start
  let listener: ((o: Offer[]) => void) | undefined
  const emit = () => listener?.(offers)
  const store = {
    now: () => NOW,
    watch: vi.fn<OfferStore['watch']>((cb) => {
      listener = cb
      cb(offers)
      return () => {
        listener = undefined
      }
    }),
    add: vi.fn((o: Omit<Offer, 'id'>) => {
      offers = [...offers, { ...o, id: `o${String(offers.length + 1)}` }]
      emit()
      return Promise.resolve()
    }),
    update: vi.fn((id: string, o: Omit<Offer, 'id'>) => {
      offers = offers.map((x) => (x.id === id ? { ...o, id } : x))
      emit()
      return Promise.resolve()
    }),
    end: vi.fn((id: string) => {
      offers = offers.map((x) => (x.id === id ? { ...x, endsAt: NOW } : x))
      emit()
      return Promise.resolve()
    }),
  } satisfies OfferStore
  return store
}

function setup(store: OfferStore = memoryStore(), path = '/owner/settings/offers') {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(
    <AuthBackendContext.Provider value={signedInOwner()}>
      <OfferStoreContext.Provider value={store}>
        <RouterProvider router={router} />
      </OfferStoreContext.Provider>
    </AuthBackendContext.Provider>,
  )
  return store
}

const running = () => screen.getByRole('region', { name: 'Running now' })

describe('owner offers (CX-004)', () => {
  it('V-1: the owner creates an offer with a last day; it runs to the end of that day', async () => {
    const store = setup()
    expect(await screen.findByRole('heading', { name: 'Offers', level: 1 })).toBeInTheDocument()
    expect(screen.getByText('No offers yet')).toBeInTheDocument()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Add an offer' }))
    await user.type(screen.getByLabelText('Offer'), 'Festive offer: 15% off facials')
    await user.type(screen.getByLabelText('Last day'), '2026-12-31')
    expect(await axeViolations(document.body, { page: true })).toEqual([])
    await user.click(screen.getByRole('button', { name: 'Save offer' }))
    expect(store.add).toHaveBeenCalledWith({
      title: 'Festive offer: 15% off facials',
      endsAt: new Date('2026-12-31T18:30:00.000Z'),
    })
    expect(await screen.findByRole('status')).toHaveTextContent('Offer added.')
    const item = within(running()).getByRole('listitem')
    expect(item).toHaveTextContent('Festive offer: 15% off facials')
    expect(item).toHaveTextContent('Ends in 4 days 14 hrs · last day Thu 31 Dec')
    // focus goes back to Add an offer
    expect(screen.getByRole('button', { name: 'Add an offer' })).toHaveFocus()
  })

  it('V-1: every missing or invalid field is named, and nothing is saved', async () => {
    const store = setup()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Add an offer' }))
    await user.click(screen.getByRole('button', { name: 'Save offer' }))
    expect(screen.getByLabelText('Offer')).toHaveAccessibleDescription(/Enter what the offer is\./)
    expect(screen.getByLabelText('Last day')).toHaveAccessibleDescription('Choose the last day of the offer.')
    expect(screen.getByLabelText('Offer')).toHaveFocus()
    await user.type(screen.getByLabelText('Offer'), 'x'.repeat(61))
    await user.type(screen.getByLabelText('Last day'), '2026-12-26')
    await user.click(screen.getByRole('button', { name: 'Save offer' }))
    expect(screen.getByLabelText('Offer')).toHaveAccessibleDescription(/Keep it to 60 characters or fewer\./)
    expect(screen.getByLabelText('Last day')).toHaveAccessibleDescription(
      'The last day must be today or later.',
    )
    expect(store.add).not.toHaveBeenCalled()
  })

  it('V-1: the owner edits an offer: its title and last day', async () => {
    const store = setup(memoryStore([offer('o1', 'Festive offer', '2026-12-31T18:30:00.000Z')]))
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Edit: Festive offer' }))
    expect(screen.getByRole('heading', { name: 'Edit offer' })).toBeInTheDocument()
    expect(screen.getByLabelText('Offer')).toHaveValue('Festive offer')
    expect(screen.getByLabelText('Last day')).toHaveValue('2026-12-31')
    await user.clear(screen.getByLabelText('Offer'))
    await user.type(screen.getByLabelText('Offer'), 'Festive offer: 20% off facials')
    await user.clear(screen.getByLabelText('Last day'))
    await user.type(screen.getByLabelText('Last day'), '2027-01-03')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(store.update).toHaveBeenCalledWith('o1', {
      title: 'Festive offer: 20% off facials',
      endsAt: new Date('2027-01-03T18:30:00.000Z'),
    })
    expect(await screen.findByRole('status')).toHaveTextContent('Offer updated.')
    expect(within(running()).getByRole('listitem')).toHaveTextContent('last day Sun 3 Jan')
  })

  it('V-1: the owner ends an offer early, after confirming; it moves to Ended', async () => {
    const store = setup(
      memoryStore([
        offer('o1', 'Festive offer', '2026-12-31T18:30:00.000Z'),
        offer('old', 'Diwali glow', '2026-11-10T18:30:00.000Z'),
      ]),
    )
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'End now: Festive offer' }))
    const dialog = screen.getByRole('dialog', { name: 'End “Festive offer” now?' })
    expect(dialog).toHaveTextContent('It disappears from the home page at once.')
    await user.click(within(dialog).getByRole('button', { name: 'Keep it' }))
    expect(store.end).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'End now: Festive offer' }))
    await user.click(
      within(screen.getByRole('dialog', { name: 'End “Festive offer” now?' })).getByRole('button', {
        name: 'End offer',
      }),
    )
    expect(store.end).toHaveBeenCalledWith('o1')
    expect(await screen.findByRole('status')).toHaveTextContent('Offer ended.')
    expect(within(running()).getByText('No offer running right now.')).toBeInTheDocument()
    const ended = screen.getByRole('region', { name: 'Ended' })
    expect(
      within(ended)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Festive offerEnded Sun 27 Dec', 'Diwali glowEnded Tue 10 Nov'])
    expect(within(ended).queryByRole('button')).toBeNull()
  })

  it('V-1: only the 5 most recently ended offers are listed', async () => {
    const old = [1, 2, 3, 4, 5, 6].map((d) =>
      offer(`e${String(d)}`, `Old ${String(d)}`, `2026-12-0${String(d)}T18:30:00.000Z`),
    )
    setup(memoryStore(old))
    const ended = await screen.findByRole('region', { name: 'Ended' })
    expect(
      within(ended)
        .getAllByRole('listitem')
        .map((li) => li.textContent.split('Ended')[0]),
    ).toEqual(['Old 6', 'Old 5', 'Old 4', 'Old 3', 'Old 2'])
  })

  it('a refused save is reported and the form is kept', async () => {
    const store = memoryStore()
    store.add.mockImplementationOnce(() => Promise.reject(new Error('denied')))
    setup(store)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Add an offer' }))
    await user.type(screen.getByLabelText('Offer'), 'Festive offer')
    await user.type(screen.getByLabelText('Last day'), '2026-12-31')
    await user.click(screen.getByRole('button', { name: 'Save offer' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Couldn't save the offer. Check your connection and try again.",
    )
    expect(screen.getByLabelText('Offer')).toHaveValue('Festive offer')
    // she keeps her place: focus is back in the reopened form, not lost on the page
    expect(screen.getByLabelText('Offer')).toHaveFocus()
  })

  it('a load failure can be retried', async () => {
    const store = memoryStore()
    let calls = 0
    store.watch.mockImplementation((cb: (o: Offer[]) => void, onError: () => void) => {
      calls += 1
      if (calls === 1) onError()
      else cb([])
      return () => undefined
    })
    setup(store)
    expect(await screen.findByText("Couldn't load offers.")).toBeInTheDocument()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => {
      expect(screen.getByText('No offers yet')).toBeInTheDocument()
    })
  })

  it('Settings links to Offers', async () => {
    setup(memoryStore(), '/owner/settings')
    expect(await screen.findByRole('link', { name: /Offers/ })).toHaveAttribute(
      'href',
      '/owner/settings/offers',
    )
  })
})

describe('offline: an empty answer from the phone cache is not an answer (audit 2026-12-29, finding 4)', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
  })
  /** The store's first answer is the phone's empty cache; `server` answers later. */
  function cachedEmpty() {
    let listener: ((o: Offer[], meta?: AnswerMeta) => void) | undefined
    const store = memoryStore()
    store.watch.mockImplementation((cb: (o: Offer[], meta?: AnswerMeta) => void) => {
      listener = cb
      cb([], { fromCache: true })
      return () => undefined
    })
    const server = (o: Offer[]) => {
      act(() => {
        listener?.(o, { fromCache: false })
      })
    }
    return { store, server }
  }

  it('offline: says it could not load, never "No offers yet", until the server answers', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const { store, server } = cachedEmpty()
    setup(store)
    expect(await screen.findByText("Couldn't load offers.")).toBeInTheDocument()
    expect(screen.queryByText('No offers yet')).not.toBeInTheDocument()
    server([offer('o1', 'Festive offer', '2026-12-31T23:59:59+05:30')])
    expect(await screen.findByText('Festive offer')).toBeInTheDocument()
    expect(screen.queryByText("Couldn't load offers.")).not.toBeInTheDocument()
  })

  it('online: keeps loading; after 10 s with no server answer it says it could not load', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
    const { store } = cachedEmpty()
    setup(store)
    await waitFor(() => {
      expect(store.watch).toHaveBeenCalled()
    })
    expect(screen.getByLabelText('Loading offers')).toBeInTheDocument()
    expect(screen.queryByText('No offers yet')).not.toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(10_000)
    })
    expect(await screen.findByText("Couldn't load offers.")).toBeInTheDocument()
  })
})
