import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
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
    swap: vi.fn((a: Category, b: Category) => {
      cats = cats.map((c) =>
        c.id === a.id ? { ...c, order: b.order } : c.id === b.id ? { ...c, order: a.order } : c,
      )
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
    expect(store.swap).toHaveBeenCalledWith(START[2], { ...START[1], name: 'Waxing & bleach' })
    await waitFor(() => {
      expect(names()).toEqual(['Threading', 'Bridal', 'Waxing & bleach', 'Nails'])
    })
    expect(screen.getByRole('button', { name: 'Move Threading up' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Move Nails down' })).toBeDisabled()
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
    expect(await screen.findByRole('alert')).toHaveTextContent(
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
