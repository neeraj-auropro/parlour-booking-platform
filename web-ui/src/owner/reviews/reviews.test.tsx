import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../../app/routes'
import { AuthBackendContext, type AuthBackend } from '../../auth/backend'
import { axeViolations } from '../../test/axe'
import { fakeAuth, signedInOwner } from '../../test/fakeAuth'
import type { AnswerMeta } from '../../firebase/serverAnswer'
import {
  ReviewAdminStoreContext,
  UNKNOWN_CUSTOMER,
  type OwnerReview,
  type ReviewAdminStore,
} from './reviewAdminStore'

const WAITING: OwnerReview = {
  id: 'w1',
  rating: 5,
  comment: 'Lovely facial, very gentle.',
  approved: false,
  decided: false,
  sentDate: '2026-12-20',
  customerName: 'Meena',
}
const SHOWN: OwnerReview = {
  ...WAITING,
  id: 's1',
  rating: 4,
  comment: 'A bit of a wait on Saturday.',
  approved: true,
  decided: true,
  customerName: 'Asha',
}
const HIDDEN: OwnerReview = { ...WAITING, id: 'x1', rating: 2, comment: 'Too slow.', decided: true }

function memoryStore(list: OwnerReview[] | 'never' | 'fail' = [WAITING]) {
  // Pushing before the screen has subscribed would be lost; fail loudly instead of waiting for data that never comes.
  let push: (l: OwnerReview[]) => void = () => {
    throw new Error('push() before the screen called watch()')
  }
  const store = {
    push: (l: OwnerReview[]) => {
      act(() => {
        push(l)
      })
    },
    watch: vi.fn((cb: (l: OwnerReview[]) => void, onError: () => void) => {
      push = cb
      if (list === 'fail') onError()
      else if (list !== 'never') cb(list)
      return () => undefined
    }),
    setShown: vi.fn<(id: string, shown: boolean, firstName?: string) => Promise<void>>(() =>
      Promise.resolve(),
    ),
  } satisfies ReviewAdminStore & { push: (l: OwnerReview[]) => void }
  return store
}

function setup(store: ReviewAdminStore, auth: AuthBackend = signedInOwner(), path = '/owner/reviews') {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(
    <AuthBackendContext.Provider value={auth}>
      <ReviewAdminStoreContext.Provider value={store}>
        <RouterProvider router={router} />
      </ReviewAdminStoreContext.Provider>
    </AuthBackendContext.Provider>,
  )
  return router
}

const group = (name: RegExp) => screen.getByRole('region', { name })

describe('approve reviews', () => {
  it('AC-1: a waiting review shows with its stars, comment and name; Show on site approves it', async () => {
    const store = memoryStore([WAITING, SHOWN])
    setup(store)
    expect(await screen.findByRole('heading', { name: 'Reviews', level: 1 })).toBeInTheDocument()
    const waiting = await screen.findByRole('region', { name: /^Waiting \(1\)/ })
    expect(within(waiting).getByRole('img', { name: '5 out of 5 stars' })).toBeInTheDocument()
    expect(within(waiting).getByText('Lovely facial, very gentle.')).toBeInTheDocument()
    expect(within(waiting).getByText('— Meena · Sun 20 Dec')).toBeInTheDocument()
    expect(within(group(/^On your page \(1\)/)).getByText('A bit of a wait on Saturday.')).toBeInTheDocument()
    expect(await axeViolations(document.body, { page: true })).toEqual([])

    await userEvent.click(within(waiting).getByRole('button', { name: 'Show on site' }))
    expect(store.setShown).toHaveBeenCalledWith('w1', true, 'Meena')
    expect(await screen.findByRole('status')).toHaveTextContent('Shown on your page.')
    store.push([{ ...WAITING, approved: true, decided: true }, SHOWN])
    expect(screen.queryByRole('region', { name: /^Waiting/ })).not.toBeInTheDocument()
    expect(within(group(/^On your page \(2\)/)).getByText('Lovely facial, very gentle.')).toBeInTheDocument()
  })

  it('AC-1 (CX-008, C-085): Show on site says the first name customers will see, and publishes only that', async () => {
    const store = memoryStore([{ ...WAITING, customerName: 'Meena Kumari' }, SHOWN])
    setup(store)
    const waiting = await screen.findByRole('region', { name: /^Waiting \(1\)/ })
    expect(within(waiting).getByText('Shows on your page as “Meena”.')).toBeInTheDocument()
    await userEvent.click(within(waiting).getByRole('button', { name: 'Show on site' }))
    expect(store.setShown).toHaveBeenCalledWith('w1', true, 'Meena')
    // Hiding publishes nothing.
    await userEvent.click(within(group(/^On your page/)).getByRole('button', { name: 'Hide' }))
    expect(store.setShown).toHaveBeenLastCalledWith('s1', false)
  })

  it('AC-1 (CX-008): a customer whose name could not be read is never published as "Customer"', async () => {
    const store = memoryStore([{ ...WAITING, customerName: UNKNOWN_CUSTOMER }])
    setup(store)
    const waiting = await screen.findByRole('region', { name: /^Waiting \(1\)/ })
    expect(within(waiting).queryByText(/Shows on your page as/)).not.toBeInTheDocument()
    await userEvent.click(within(waiting).getByRole('button', { name: 'Show on site' }))
    expect(store.setShown).toHaveBeenCalledWith('w1', true, '')
  })

  it('AC-1: the Settings hub opens Reviews', async () => {
    setup(memoryStore(), signedInOwner(), '/owner/settings')
    await userEvent.click(await screen.findByRole('link', { name: /^Reviews/ }))
    expect(await screen.findByRole('heading', { name: 'Reviews', level: 1 })).toBeInTheDocument()
  })

  it('AC-2: Hide moves a shown review to Hidden, where it stays and can be shown again', async () => {
    const store = memoryStore([SHOWN, HIDDEN])
    setup(store)
    const shown = await screen.findByRole('region', { name: /^On your page \(1\)/ })
    await userEvent.click(within(shown).getByRole('button', { name: 'Hide' }))
    expect(store.setShown).toHaveBeenCalledWith('s1', false)
    expect(await screen.findByRole('status')).toHaveTextContent('Hidden.')
    store.push([{ ...SHOWN, approved: false }, HIDDEN])
    const hidden = group(/^Hidden \(2\)/)
    expect(within(hidden).getByText('A bit of a wait on Saturday.')).toBeInTheDocument()
    expect(within(hidden).getAllByRole('button', { name: 'Show on site' })).toHaveLength(2)
    expect(screen.queryByRole('region', { name: /^On your page/ })).not.toBeInTheDocument()
  })

  it('AC-2: Keep hidden decides a waiting review without showing it', async () => {
    const store = memoryStore([WAITING])
    setup(store)
    await userEvent.click(await screen.findByRole('button', { name: 'Keep hidden' }))
    expect(store.setShown).toHaveBeenCalledWith('w1', false)
    store.push([{ ...WAITING, decided: true }])
    expect(within(group(/^Hidden \(1\)/)).getByText('Lovely facial, very gentle.')).toBeInTheDocument()
  })

  it('V-1: the screen is for the owner only; another account never loads the reviews', async () => {
    const auth = fakeAuth()
    auth.emit({ uid: 'c1', email: 'someone@parlour.test' })
    const store = memoryStore()
    const router = setup(store, auth)
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/')
    })
    expect(screen.queryByRole('heading', { name: 'Reviews', level: 1 })).not.toBeInTheDocument()
    expect(store.watch).not.toHaveBeenCalled()
  })

  it('after a decision, focus goes to the next review in the same group, not the top of the page', async () => {
    const next = { ...WAITING, id: 'w2', comment: 'Neat threading.' }
    const store = memoryStore([WAITING, next])
    setup(store)
    await userEvent.click(
      await screen.findByRole('button', { name: 'Show on site', description: /Lovely facial/ }),
    )
    store.push([{ ...WAITING, approved: true, decided: true }, next])
    expect(screen.getByRole('button', { name: 'Show on site', description: /Neat threading/ })).toHaveFocus()
    expect(await screen.findByRole('status')).toHaveTextContent('Shown on your page.')
  })

  it('the last one in a group: focus moves to the message at once, even before the save is confirmed', async () => {
    const store = memoryStore([WAITING])
    store.setShown.mockImplementationOnce(() => new Promise<void>(() => undefined)) // offline: never confirms
    setup(store)
    await userEvent.click(await screen.findByRole('button', { name: 'Show on site' }))
    store.push([{ ...WAITING, approved: true, decided: true }]) // the cache moves the card straight away
    const status = screen.getByRole('status')
    expect(status).toHaveFocus()
    expect(status).toHaveTextContent('Saving…')
  })

  it("each button says which review it is for (the review's words and name)", async () => {
    setup(memoryStore([WAITING, SHOWN]))
    const show = await screen.findByRole('button', { name: 'Show on site' })
    expect(show).toHaveAccessibleDescription(/Lovely facial, very gentle\..*Meena/)
    expect(screen.getByRole('button', { name: 'Hide' })).toHaveAccessibleDescription(
      /A bit of a wait on Saturday\..*Asha/,
    )
  })

  it('while one save waits for the network, another review can still be decided', async () => {
    const other = { ...WAITING, id: 'w2', comment: 'Neat threading.' }
    const store = memoryStore([WAITING, other])
    store.setShown.mockImplementationOnce(() => new Promise<void>(() => undefined)) // offline: never confirms
    setup(store)
    const first = (await screen.findByText('Lovely facial, very gentle.')).closest('li')
    const second = screen.getByText('Neat threading.').closest('li')
    if (!first || !second) throw new Error('cards missing')
    await userEvent.click(within(first).getByRole('button', { name: 'Show on site' }))
    expect(within(first).getByRole('button', { name: 'Show on site' })).toBeDisabled()
    const keep = within(second).getByRole('button', { name: 'Keep hidden' })
    expect(keep).toBeEnabled()
    await userEvent.click(keep)
    expect(store.setShown).toHaveBeenLastCalledWith('w2', false)
  })

  it('a failed save says so and the review stays where it was', async () => {
    const store = memoryStore([WAITING])
    store.setShown.mockRejectedValueOnce(new Error('offline'))
    setup(store)
    const show = await screen.findByRole('button', { name: 'Show on site' })
    await userEvent.click(show)
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Couldn't save. Check your connection and try again.",
    )
    expect(group(/^Waiting \(1\)/)).toBeInTheDocument()
    expect(show).toBeEnabled()
  })

  it('shows loading, then nothing yet; and an error with Try again', async () => {
    const never = memoryStore('never')
    setup(never)
    expect(await screen.findByRole('status', { name: 'Loading reviews' })).toBeInTheDocument()
    // The skeleton can show before React has run the effect that subscribes (the route is lazy, and under load the
    // scheduler splits the work), so wait for the subscription before pushing data through it.
    await waitFor(() => {
      expect(never.watch).toHaveBeenCalled()
    })
    never.push([])
    expect(screen.getByRole('heading', { name: 'No reviews yet' })).toBeInTheDocument()
  })

  it('a load error offers Try again, which watches again', async () => {
    const store = memoryStore('fail')
    setup(store)
    expect(await screen.findByText("Couldn't load reviews.")).toBeInTheDocument()
    store.watch.mockImplementation((cb: (l: OwnerReview[]) => void) => {
      cb([WAITING])
      return () => undefined
    })
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Lovely facial, very gentle.')).toBeInTheDocument()
    expect(await axeViolations(document.body, { page: true })).toEqual([])
  })
})

describe('offline: an empty answer from the phone cache is not an answer (audit 2026-12-29, finding 4)', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
  })
  /** The store's first answer is the phone's empty cache; `server` answers later. */
  function cachedEmpty() {
    let listener: ((l: OwnerReview[], meta?: AnswerMeta) => void) | undefined
    const store = memoryStore()
    store.watch.mockImplementation((cb: (l: OwnerReview[], meta?: AnswerMeta) => void) => {
      listener = cb
      cb([], { fromCache: true })
      return () => undefined
    })
    const server = (l: OwnerReview[]) => {
      act(() => {
        listener?.(l, { fromCache: false })
      })
    }
    return { store, server }
  }

  it('offline: says it could not load, never "No reviews yet", until the server answers', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const { store, server } = cachedEmpty()
    setup(store)
    expect(await screen.findByText("Couldn't load reviews.")).toBeInTheDocument()
    expect(screen.queryByText('No reviews yet')).not.toBeInTheDocument()
    server([WAITING])
    expect(await screen.findByText('Lovely facial, very gentle.')).toBeInTheDocument()
    expect(screen.queryByText("Couldn't load reviews.")).not.toBeInTheDocument()
  })

  it('online: keeps loading; after 10 s with no server answer it says it could not load', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
    const { store } = cachedEmpty()
    setup(store)
    await waitFor(() => {
      expect(store.watch).toHaveBeenCalled()
    })
    expect(screen.getByLabelText('Loading reviews')).toBeInTheDocument()
    expect(screen.queryByText('No reviews yet')).not.toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(10_000)
    })
    expect(await screen.findByText("Couldn't load reviews.")).toBeInTheDocument()
  })
})
