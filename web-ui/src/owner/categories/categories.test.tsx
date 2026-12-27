import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../../app/routes'
import { AuthBackendContext } from '../../auth/backend'
import { axeViolations } from '../../test/axe'
import { signedInOwner } from '../../test/fakeAuth'
import { CategoryStoreContext, type Category, type CategoryStore } from './categoryStore'

/** In-memory store that behaves like the live Firestore listener. */
function memoryStore(start: Category[], visibleServices: Record<string, number> = {}) {
  let cats = [...start]
  let listener: ((c: Category[]) => void) | undefined
  const push = () => listener?.([...cats].sort((a, b) => a.order - b.order))
  const store: CategoryStore = {
    watch: vi.fn((cb: (c: Category[]) => void) => {
      listener = cb
      push()
      return () => {
        listener = undefined
      }
    }),
    add: vi.fn((name: string, order: number) => {
      cats.push({ id: name.toLowerCase(), name, order })
      push()
      return Promise.resolve()
    }),
    rename: vi.fn((id: string, name: string) => {
      cats = cats.map((c) => (c.id === id ? { ...c, name } : c))
      push()
      return Promise.resolve()
    }),
    reorder: vi.fn((ids: string[]) => {
      cats = cats.map((c) => ({ ...c, order: ids.indexOf(c.id) + 1 }))
      push()
      return Promise.resolve()
    }),
    visibleServiceCount: vi.fn((id: string) => Promise.resolve(visibleServices[id] ?? 0)),
    remove: vi.fn((id: string) => {
      cats = cats.filter((c) => c.id !== id)
      push()
      return Promise.resolve()
    }),
  }
  return store
}

const START: Category[] = [
  { id: 'threading', name: 'Threading', order: 1 },
  { id: 'waxing', name: 'Waxing', order: 2 },
  { id: 'bridal', name: 'Bridal', order: 3 },
]

function setup(store: CategoryStore) {
  const router = createMemoryRouter(routes, { initialEntries: ['/owner/settings/categories'] })
  render(
    <AuthBackendContext.Provider value={signedInOwner()}>
      <CategoryStoreContext.Provider value={store}>
        <RouterProvider router={router} />
      </CategoryStoreContext.Provider>
    </AuthBackendContext.Provider>,
  )
  return router
}

const names = () =>
  within(screen.getByRole('list', { name: 'Categories' }))
    .getAllByRole('heading', { level: 2 })
    .map((h) => h.textContent)

describe('manage categories', () => {
  it('AC-1: she adds, renames or reorders a category and the list shows the new order at once', async () => {
    const store = memoryStore(START)
    setup(store)
    expect(await screen.findByRole('heading', { name: 'Categories', level: 1 })).toBeInTheDocument()
    expect(names()).toEqual(['Threading', 'Waxing', 'Bridal'])
    expect(await axeViolations(document.body, { page: true })).toEqual([])
    const user = userEvent.setup()

    await user.type(screen.getByLabelText('New category'), 'Nails')
    await user.click(screen.getByRole('button', { name: 'Add a category' }))
    expect(store.add).toHaveBeenCalledWith('Nails', 4)
    await waitFor(() => {
      expect(names()).toEqual(['Threading', 'Waxing', 'Bridal', 'Nails'])
    })

    await user.click(screen.getByRole('button', { name: 'Rename Waxing' }))
    const field = screen.getByLabelText('Name for Waxing')
    await user.clear(field)
    await user.type(field, 'Waxing & bleach')
    await user.click(screen.getByRole('button', { name: 'Save name' }))
    await waitFor(() => {
      expect(names()).toEqual(['Threading', 'Waxing & bleach', 'Bridal', 'Nails'])
    })

    await user.click(screen.getByRole('button', { name: 'Move Bridal up' }))
    expect(store.reorder).toHaveBeenCalledWith(['threading', 'bridal', 'waxing', 'nails'])
    await waitFor(() => {
      expect(names()).toEqual(['Threading', 'Bridal', 'Waxing & bleach', 'Nails'])
    })
    expect(screen.getByRole('button', { name: 'Move Threading up' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Move Nails down' })).toBeDisabled()
  })

  it('AC-1: categories that share an order value can still be moved (the whole list is renumbered)', async () => {
    const store = memoryStore([
      { id: 'a', name: 'Alpha', order: 1 },
      { id: 'b', name: 'Beta', order: 1 },
      { id: 'c', name: 'Gamma', order: 1 },
    ])
    setup(store)
    const before = await screen.findAllByRole('heading', { level: 2 })
    const last = before[before.length - 1].textContent
    await userEvent.setup().click(screen.getByRole('button', { name: `Move ${last} up` }))
    await waitFor(() => {
      expect(names().indexOf(last)).toBe(1)
    })
  })

  it('AC-1: after a move, focus stays on the moved category and the new position is announced', async () => {
    setup(memoryStore(START))
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Move Bridal up' }))
    expect(await screen.findByText('Bridal moved to position 2.')).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Move Bridal up' })).toHaveFocus()
    })
    await user.click(screen.getByRole('button', { name: 'Move Bridal up' }))
    // At the top "up" is no longer possible, so focus moves to "down" on the same category.
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Move Bridal down' })).toHaveFocus()
    })
  })

  it('AC-1: renaming puts focus in the name field and returns it to Rename afterwards', async () => {
    setup(memoryStore(START))
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Rename Waxing' }))
    expect(screen.getByLabelText('Name for Waxing')).toHaveFocus()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Rename Waxing' })).toHaveFocus()
    })
  })

  it('AC-1: with no connection the screen never hangs waiting — the change shows and the controls stay usable', async () => {
    const store = memoryStore(START)
    const realAdd = store.add
    store.add = vi.fn((name: string, order: number) => {
      void realAdd(name, order) // the local listener shows it at once…
      return new Promise<void>(() => undefined) // …but the server never confirms (offline)
    })
    setup(store)
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('New category'), 'Nails')
    await user.click(screen.getByRole('button', { name: 'Add a category' }))
    await waitFor(() => {
      expect(names()).toContain('Nails')
    })
    expect(screen.getByLabelText('New category')).toHaveValue('')
    expect(screen.getByRole('button', { name: 'Add a category' })).not.toHaveAttribute('aria-busy', 'true')
    expect(screen.getByRole('button', { name: 'Move Bridal up' })).toBeEnabled()
  })

  it('AC-1: a name must be given and kept to 40 characters', async () => {
    const store = memoryStore(START)
    setup(store)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Add a category' }))
    expect(screen.getByLabelText('New category')).toHaveAccessibleDescription('Enter a category name.')
    await user.type(screen.getByLabelText('New category'), 'x'.repeat(41))
    await user.click(screen.getByRole('button', { name: 'Add a category' }))
    expect(screen.getByLabelText('New category')).toHaveAccessibleDescription(
      'Keep it to 40 characters or fewer.',
    )
    expect(store.add).not.toHaveBeenCalled()
  })

  it('AC-2: a category with services showing cannot be deleted until they are moved or hidden', async () => {
    const store = memoryStore(START, { threading: 2 })
    setup(store)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Delete Threading' }))
    // Shown inside that category's card, so it is on screen where she tapped.
    const card = screen.getByRole('heading', { name: 'Threading', level: 2 }).closest('li') as HTMLElement
    expect(await within(card).findByRole('alert')).toHaveTextContent(
      'Threading still has 2 services showing. Move or hide them first.',
    )
    expect(store.remove).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Delete Bridal' }))
    const dialog = await screen.findByRole('dialog', { name: 'Delete Bridal?' })
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))
    expect(store.remove).toHaveBeenCalledWith('bridal')
    await waitFor(() => {
      expect(names()).toEqual(['Threading', 'Waxing'])
    })
  })

  it('shows a clear message when there are no categories, and an error with Try again when loading fails', async () => {
    const empty = memoryStore([])
    setup(empty)
    expect(await screen.findByText('No categories yet')).toBeInTheDocument()
  })

  it('a load error offers Try again', async () => {
    const store = memoryStore(START)
    store.watch = vi.fn((_cb: (c: Category[]) => void, onError: () => void) => {
      onError()
      return () => undefined
    })
    setup(store)
    expect(await screen.findByText("Couldn't load categories.")).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })

  it('Settings links to Categories', async () => {
    const router = createMemoryRouter(routes, { initialEntries: ['/owner/settings'] })
    render(
      <AuthBackendContext.Provider value={signedInOwner()}>
        <CategoryStoreContext.Provider value={memoryStore(START)}>
          <RouterProvider router={router} />
        </CategoryStoreContext.Provider>
      </AuthBackendContext.Provider>,
    )
    await userEvent.setup().click(await screen.findByRole('link', { name: /Categories/ }))
    expect(await screen.findByRole('heading', { name: 'Categories', level: 1 })).toBeInTheDocument()
  })
})

describe('offline: an empty category list from the phone cache is not an answer (CX-013)', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
  })
  /** The store's first answer is the phone's empty cache; `server` answers later. */
  function cachedEmpty() {
    const store = memoryStore([])
    let listener: ((d: Category[], meta?: { fromCache: boolean }) => void) | undefined
    store.watch = vi.fn((cb: (d: Category[], meta?: { fromCache: boolean }) => void) => {
      listener = cb
      cb([], { fromCache: true })
      return () => undefined
    })
    const server = () => {
      act(() => {
        listener?.([], { fromCache: false })
      })
    }
    return { store, server }
  }

  it('offline: says it could not load, never "No categories yet", until the server answers', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const { store, server } = cachedEmpty()
    setup(store)
    expect(await screen.findByText("Couldn't load categories.")).toBeInTheDocument()
    expect(screen.queryByText('No categories yet')).not.toBeInTheDocument()
    server()
    expect(await screen.findByText('No categories yet')).toBeInTheDocument()
  })

  it('online: keeps loading; after 10 s with no server answer it says it could not load', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
    const { store } = cachedEmpty()
    setup(store)
    await waitFor(() => {
      expect(store.watch).toHaveBeenCalled()
    })
    expect(screen.queryByText('No categories yet')).not.toBeInTheDocument()
    expect(screen.queryByText("Couldn't load categories.")).not.toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(10_000)
    })
    expect(await screen.findByText("Couldn't load categories.")).toBeInTheDocument()
  })

  it('a store error stays until Try again, even if another of its listeners keeps answering', async () => {
    const store = memoryStore([{ id: 'c1', name: 'Facial', order: 1 }])
    const real = store.watch
    store.watch = vi.fn((cb: (d: Category[], meta?: { fromCache: boolean }) => void, onError: () => void) =>
      real((d) => {
        cb(d, { fromCache: false })
        onError() // one listener failed (permission, quota)…
        cb(d, { fromCache: false }) // …while another one still sends
      }, onError),
    )
    setup(store)
    expect(await screen.findByText("Couldn't load categories.")).toBeInTheDocument()
  })
})
