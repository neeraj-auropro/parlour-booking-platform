import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { routes } from '../app/routes'
import { axeViolations } from '../test/axe'
import { MenuStoreContext, type MenuStore } from './menuStore'
import { readSelection, type MenuData } from './selection'

const DATA: MenuData = {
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
    { id: 'hidden', categoryId: 'brow', name: 'Old wax', minutes: 30, price: 300, order: 3, visible: false },
  ],
  packages: [
    { id: 'p1', name: 'Glow', price: 820, serviceIds: ['facial', 'thread'], order: 1, visible: true },
  ],
}

function memoryStore(data: MenuData = DATA) {
  let listener: ((d: MenuData) => void) | undefined
  const store: MenuStore & { push: (d: MenuData) => void } = {
    watch: vi.fn((cb: (d: MenuData) => void) => {
      listener = cb
      cb(data)
      return () => {
        listener = undefined
      }
    }),
    push: (d) => {
      listener?.(d)
    },
  }
  return store
}

function setup(store: MenuStore = memoryStore()) {
  const router = createMemoryRouter(routes, { initialEntries: ['/menu'] })
  render(
    <MenuStoreContext.Provider value={store}>
      <RouterProvider router={router} />
    </MenuStoreContext.Provider>,
  )
  return { store, router }
}

const bar = () => screen.getByRole('region', { name: 'Your selection' })

beforeEach(() => {
  sessionStorage.clear()
})

describe('choose services', () => {
  it('AC-1: Facial ₹800 60 min + Threading ₹50 15 min → ₹850 and 1 hr 15 min, and either can be removed', async () => {
    const { router } = setup()
    expect(await screen.findByRole('heading', { name: 'Services & prices', level: 1 })).toBeInTheDocument()
    expect(screen.queryByText('Old wax')).toBeNull()
    expect(within(bar()).getByText('Pick at least one')).toBeInTheDocument()
    expect(within(bar()).getByRole('link', { name: 'Pick a time' })).toHaveAttribute('aria-disabled', 'true')
    expect(await axeViolations(document.body, { page: true })).toEqual([])

    const user = userEvent.setup()
    const facial = screen.getByRole('button', { name: /^Fruit facial/ })
    await user.click(facial)
    await user.click(screen.getByRole('button', { name: /^Eyebrow threading/ }))
    expect(facial).toHaveAttribute('aria-pressed', 'true')
    expect(within(bar()).getByText('2 selected')).toBeInTheDocument()
    expect(within(bar()).getByText('₹850 · 1 hr 15 min')).toBeInTheDocument()
    expect(readSelection()).toEqual({ services: ['facial', 'thread'], packages: [] })

    // Remove either one.
    await user.click(facial)
    expect(facial).toHaveAttribute('aria-pressed', 'false')
    expect(within(bar()).getByText('1 selected')).toBeInTheDocument()
    expect(within(bar()).getByText('₹50 · 15 min')).toBeInTheDocument()

    await user.click(within(bar()).getByRole('link', { name: 'Pick a time' }))
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/book/slots')
    })
  })

  it('AC-1: packages are shown with what is included and the saving, and can be picked as one item', async () => {
    setup()
    const user = userEvent.setup()
    const pkg = await screen.findByRole('button', { name: /^Glow/ })
    expect(pkg).toHaveTextContent('Fruit facial, Eyebrow threading')
    expect(pkg).toHaveTextContent('1 hr 15 min · save ₹30')
    await user.click(pkg)
    expect(within(bar()).getByText('₹820 · 1 hr 15 min')).toBeInTheDocument()
  })

  it('AC-1: category chips show one category at a time', async () => {
    setup()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Threading', pressed: false }))
    expect(screen.queryByRole('button', { name: /^Fruit facial/ })).toBeNull()
    expect(screen.getByRole('button', { name: /^Eyebrow threading/ })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'All', pressed: false }))
    expect(screen.getByRole('button', { name: /^Fruit facial/ })).toBeInTheDocument()
  })

  it('V-1: totals come from current service data, not values cached when the page loaded', async () => {
    const store = memoryStore()
    setup(store)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: /^Fruit facial/ }))
    await user.click(screen.getByRole('button', { name: /^Eyebrow threading/ }))
    // Hours later the owner changes the facial's price and hides threading.
    act(() => {
      store.push({
        ...DATA,
        services: DATA.services.map((s) =>
          s.id === 'facial' ? { ...s, price: 900 } : s.id === 'thread' ? { ...s, visible: false } : s,
        ),
      })
    })
    await waitFor(() => {
      expect(within(bar()).getByText('₹900 · 1 hr')).toBeInTheDocument()
    })
    expect(screen.getByRole('status')).toHaveTextContent(
      "Eyebrow threading is no longer offered, so it isn't counted.",
    )
    expect(within(bar()).getByText('1 selected')).toBeInTheDocument()
    // If the owner shows it again moments later (mid-edit), it counts again: nothing was thrown away.
    act(() => {
      store.push({
        ...DATA,
        services: DATA.services.map((s) => (s.id === 'facial' ? { ...s, price: 900 } : s)),
      })
    })
    await waitFor(() => {
      expect(within(bar()).getByText('₹950 · 1 hr 15 min')).toBeInTheDocument()
    })
  })

  it('the selection is still there after going back to the menu', async () => {
    sessionStorage.setItem('parlour.selection', JSON.stringify({ services: ['thread'], packages: [] }))
    setup()
    expect(await screen.findByRole('button', { name: /^Eyebrow threading/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it('V-1: the "no longer offered" notice is shown once, not again on every update', async () => {
    const store = memoryStore()
    setup(store)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: /^Eyebrow threading/ }))
    const hidden = {
      ...DATA,
      services: DATA.services.map((s) => (s.id === 'thread' ? { ...s, visible: false } : s)),
    }
    act(() => {
      store.push(hidden)
    })
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('no longer offered')
    })
    await user.click(screen.getByRole('button', { name: /^Fruit facial/ }))
    expect(screen.getByRole('status')).toHaveTextContent('')
    act(() => {
      store.push({ ...hidden })
    })
    expect(screen.getByRole('status')).toHaveTextContent('')
  })

  it('AC-1: a service is never counted twice when a package already includes it', async () => {
    setup()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: /^Fruit facial/ }))
    await user.click(screen.getByRole('button', { name: /^Glow/ }))
    expect(screen.getByRole('status')).toHaveTextContent(
      'Glow already includes Fruit facial, so it was taken off.',
    )
    expect(screen.getByRole('button', { name: /^Fruit facial/ })).toHaveAttribute('aria-pressed', 'false')
    expect(within(bar()).getByText('₹820 · 1 hr 15 min')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /^Eyebrow threading/ }))
    expect(screen.getByRole('status')).toHaveTextContent('Eyebrow threading is already included in Glow.')
    expect(within(bar()).getByText('1 selected')).toBeInTheDocument()
  })

  it('AC-1: a chosen category that disappears falls back to all services', async () => {
    const store = memoryStore()
    setup(store)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Threading', pressed: false }))
    act(() => {
      store.push({ ...DATA, categories: DATA.categories.filter((c) => c.id !== 'brow') })
    })
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'All', pressed: true })).toBeInTheDocument()
    })
    expect(screen.getByRole('button', { name: /^Fruit facial/ })).toBeInTheDocument()
  })

  it('AC-1: "Pick a time" goes nowhere until something is picked', async () => {
    const { router } = setup()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('link', { name: 'Pick a time' }))
    expect(router.state.location.pathname).toBe('/menu')
  })

  it('shows a skeleton while the menu loads', async () => {
    setup({ watch: () => () => undefined })
    expect(await screen.findByLabelText('Loading the menu')).toBeInTheDocument()
  })

  it('shows an empty state when there is nothing on the menu', async () => {
    const empty = memoryStore({ categories: [], services: [], packages: [] })
    setup(empty)
    expect(await screen.findByText('No services yet')).toBeInTheDocument()
  })

  describe('offline: an empty menu from the phone cache is not an answer (CX-013)', () => {
    const EMPTY: MenuData = { categories: [], services: [], packages: [] }
    /** A store whose first answer comes from the cache; `server` pushes the later answer from the server. */
    function cachedFirst(cached: MenuData) {
      let listener: ((d: MenuData, meta?: { fromCache: boolean }) => void) | undefined
      const store: MenuStore = {
        watch: (cb) => {
          listener = cb
          cb(cached, { fromCache: true })
          return () => {
            listener = undefined
          }
        },
      }
      return {
        store,
        /** Resolves once the menu screen (a lazy chunk) is subscribed: answers and timers only count from then. */
        watching: () =>
          vi.waitFor(() => {
            expect(listener).toBeDefined()
          }),
        server: (d: MenuData) => {
          act(() => {
            listener?.(d, { fromCache: false })
          })
        },
      }
    }
    let online: MockInstance<() => boolean>
    beforeEach(() => {
      online = vi.spyOn(navigator, 'onLine', 'get')
    })
    afterEach(() => {
      online.mockRestore()
      vi.useRealTimers()
    })

    it('online: keeps loading until the server answers, never "No services yet" from the empty cache', async () => {
      online.mockReturnValue(true)
      const { store, server, watching } = cachedFirst(EMPTY)
      setup(store)
      await watching()
      expect(await screen.findByLabelText('Loading the menu')).toBeInTheDocument()
      expect(screen.queryByText('No services yet')).not.toBeInTheDocument()
      server(EMPTY)
      expect(await screen.findByText('No services yet')).toBeInTheDocument()
    })

    it('"online" but no internet (data pack over, Wi-Fi sign-in page): after 10 s it says it could not load, not loading forever', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true })
      online.mockReturnValue(true)
      const { store, watching } = cachedFirst(EMPTY)
      setup(store)
      await watching()
      expect(await screen.findByLabelText('Loading the menu')).toBeInTheDocument()
      act(() => {
        vi.advanceTimersByTime(9_000)
      })
      expect(screen.getByLabelText('Loading the menu')).toBeInTheDocument()
      act(() => {
        vi.advanceTimersByTime(1_000)
      })
      expect(screen.getByText("Couldn't load the menu.")).toBeInTheDocument()
      expect(screen.queryByText('No services yet')).not.toBeInTheDocument()
    })

    it('online: a server answer before 10 s stops the wait (no error later)', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true })
      online.mockReturnValue(true)
      const { store, server, watching } = cachedFirst(EMPTY)
      setup(store)
      await watching()
      expect(await screen.findByLabelText('Loading the menu')).toBeInTheDocument()
      server(DATA)
      expect(await screen.findByRole('button', { name: /^Fruit facial/ })).toBeInTheDocument()
      act(() => {
        vi.advanceTimersByTime(20_000)
      })
      expect(screen.queryByText("Couldn't load the menu.")).not.toBeInTheDocument()
    })

    it('offline: says the menu could not load (with Try again), then shows it when the server answers', async () => {
      online.mockReturnValue(false)
      const { store, server, watching } = cachedFirst(EMPTY)
      setup(store)
      await watching()
      expect(await screen.findByText("Couldn't load the menu.")).toBeInTheDocument()
      expect(screen.getByText('Check your connection and try again.')).toBeInTheDocument()
      expect(screen.queryByText('No services yet')).not.toBeInTheDocument()
      server(DATA)
      expect(await screen.findByRole('button', { name: /^Fruit facial/ })).toBeInTheDocument()
    })

    it('a menu kept in the cache is shown offline', async () => {
      online.mockReturnValue(false)
      setup(cachedFirst(DATA).store)
      expect(await screen.findByRole('button', { name: /^Fruit facial/ })).toBeInTheDocument()
    })
  })

  it('a load failure can be retried', async () => {
    let calls = 0
    const store: MenuStore = {
      watch: (cb, onError) => {
        if (calls++ === 0) onError()
        else cb(DATA)
        return () => undefined
      },
    }
    setup(store)
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('button', { name: /^Fruit facial/ })).toBeInTheDocument()
  })
  it('C-037: at most 4 items per booking; a fifth is refused with a note', async () => {
    const many = (n: number) => ({
      id: `s${String(n)}`,
      categoryId: 'face',
      name: `Service ${String(n)}`,
      minutes: 15,
      price: 100,
      order: 10 + n,
      visible: true,
    })
    setup(memoryStore({ ...DATA, services: [...DATA.services, many(1), many(2), many(3), many(4)] }))
    const user = userEvent.setup()
    for (const n of [1, 2, 3, 4])
      await user.click(await screen.findByRole('button', { name: new RegExp(`^Service ${String(n)}`) }))
    expect(within(bar()).getByText('4 selected')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /^Fruit facial/ }))
    expect(screen.getByRole('status')).toHaveTextContent('You can book up to 4 items at a time.')
    expect(screen.getByRole('button', { name: /^Fruit facial/ })).toHaveAttribute('aria-pressed', 'false')
    await user.click(screen.getByRole('button', { name: /^Glow/ }))
    expect(within(bar()).getByText('4 selected')).toBeInTheDocument()
    // Removing one makes room again.
    await user.click(screen.getByRole('button', { name: /^Service 4/ }))
    await user.click(screen.getByRole('button', { name: /^Fruit facial/ }))
    expect(within(bar()).getByText('4 selected')).toBeInTheDocument()
  })
})

describe('CX-002 service menu', () => {
  const WITH_TEXT: MenuData = {
    ...DATA,
    services: DATA.services.map((s) =>
      s.id === 'facial' ? { ...s, description: 'Cleanses and brightens; for all skin types.' } : s,
    ),
  }
  const service = (name: RegExp) => screen.getByRole('button', { name })

  it('AC-1: services are grouped by category with price, duration and description, and Add to booking on each', async () => {
    setup(memoryStore(WITH_TEXT))
    const facial = await screen.findByRole('region', { name: 'Facial' })
    const threading = screen.getByRole('region', { name: 'Threading' })
    const fruit = within(facial).getByRole('button', { name: /^Fruit facial/ })
    expect(fruit).toHaveTextContent('1 hr')
    expect(fruit).toHaveTextContent('₹800')
    expect(fruit).toHaveTextContent('Cleanses and brightens; for all skin types.')
    expect(within(threading).getByRole('button', { name: /^Eyebrow threading/ })).toHaveTextContent('15 min')
    // Every service on the menu has its own Add to booking, and only services are in the category groups.
    for (const region of [facial, threading])
      for (const b of within(region).getAllByRole('button')) {
        expect(b).toHaveTextContent('Add to booking')
        expect(b).toHaveAttribute('aria-pressed', 'false')
      }
    await userEvent.click(fruit)
    expect(service(/^Fruit facial/)).toHaveAttribute('aria-pressed', 'true')
    expect(within(service(/^Fruit facial/)).getByText('Added ✓')).toHaveAttribute('aria-hidden', 'true')
    // A toggle keeps one name: the pressed state says it was added, so the name is not changed to "Added".
    expect(service(/^Fruit facial/)).toHaveAccessibleName(/Add to booking$/)
    expect(service(/^Fruit facial/)).not.toHaveAccessibleName(/Added/)
    expect(within(bar()).getByText('1 selected')).toBeInTheDocument()
    expect(await axeViolations(document.body)).toEqual([])
  })

  it('V-1: a service without a description shows no empty line', async () => {
    setup(memoryStore(WITH_TEXT))
    const fruit = await screen.findByRole('button', { name: /^Fruit facial/ })
    expect(within(fruit).getByTestId('service-description')).toHaveTextContent('Cleanses and brightens')
    expect(within(service(/^Eyebrow threading/)).queryByTestId('service-description')).toBeNull()
  })

  it('V-1: a description of spaces only is no description either', async () => {
    setup(
      memoryStore({
        ...DATA,
        services: DATA.services.map((s) =>
          s.id === 'thread'
            ? { ...s, description: '   ' }
            : s.id === 'facial'
              ? { ...s, description: 'Cleanses and brightens.' }
              : s,
        ),
      }),
    )
    // A real description shows, so the blank one is hidden by the guard, not because none are rendered.
    const fruit = await screen.findByRole('button', { name: /^Fruit facial/ })
    expect(within(fruit).getByTestId('service-description')).toHaveTextContent('Cleanses and brightens.')
    const thread = screen.getByRole('button', { name: /^Eyebrow threading/ })
    expect(within(thread).queryByTestId('service-description')).toBeNull()
  })
})
