import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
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
    expect(router.state.location.pathname).toBe('/book/slots')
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
      'Eyebrow threading is no longer offered and was removed from your selection.',
    )
    expect(readSelection()).toEqual({ services: ['facial'], packages: [] })
  })

  it('the selection is still there after going back to the menu', async () => {
    sessionStorage.setItem('parlour.selection', JSON.stringify({ services: ['thread'], packages: [] }))
    setup()
    expect(await screen.findByRole('button', { name: /^Eyebrow threading/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it('loading, empty and error states', async () => {
    const empty = memoryStore({ categories: [], services: [], packages: [] })
    setup(empty)
    expect(await screen.findByText('No services yet')).toBeInTheDocument()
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
})
