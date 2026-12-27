import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../../app/routes'
import { AuthBackendContext } from '../../auth/backend'
import type { Block } from '../../booking/blocks'
import { axeViolations } from '../../test/axe'
import { signedInOwner } from '../../test/fakeAuth'
import { BlockStoreContext, type BlockStore, type BookingInBlock } from './blockStore'

const PAST: Block = { id: 'old', from: '2026-11-01', to: '2026-11-02', start: null, end: null, reason: 'Old' }
const WEDDING: Block = {
  id: 'w',
  from: '2026-12-15',
  to: '2026-12-15',
  start: '14:00',
  end: '17:00',
  reason: '',
}

function memoryStore(initial: Block[] = [PAST, WEDDING], inside: BookingInBlock[] = []) {
  let blocks = initial
  let listener: ((b: Block[]) => void) | undefined
  let next = 1
  const store: BlockStore = {
    today: () => '2026-12-10',
    watch: vi.fn((cb: (b: Block[]) => void) => {
      listener = cb
      cb(blocks)
      return () => {
        listener = undefined
      }
    }),
    bookingsInside: vi.fn(() => Promise.resolve(inside)),
    add: vi.fn((draft: Omit<Block, 'id'>) => {
      blocks = [...blocks, { ...draft, id: `n${String(next++)}` }]
      listener?.(blocks)
      return Promise.resolve()
    }),
    remove: vi.fn((id: string) => {
      blocks = blocks.filter((b) => b.id !== id)
      listener?.(blocks)
      return Promise.resolve()
    }),
  }
  return store
}

function setup(store: BlockStore = memoryStore()) {
  const router = createMemoryRouter(routes, { initialEntries: ['/owner/settings/days-off'] })
  render(
    <AuthBackendContext.Provider value={signedInOwner()}>
      <BlockStoreContext.Provider value={store}>
        <RouterProvider router={router} />
      </BlockStoreContext.Provider>
    </AuthBackendContext.Provider>,
  )
  return store
}

async function fillDates(from: string, to: string) {
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'Block dates' }))
  await user.clear(screen.getByLabelText('From'))
  await user.type(screen.getByLabelText('From'), from)
  await user.clear(screen.getByLabelText('To'))
  await user.type(screen.getByLabelText('To'), to)
  return user
}

const list = () => screen.getByRole('list', { name: 'Days off' })

describe('blocked dates', () => {
  it('AC-1: a blocked date shows as closed with the reason the owner chose to show', async () => {
    const store = setup()
    expect(await screen.findByRole('heading', { name: 'Days off', level: 1 })).toBeInTheDocument()
    // Upcoming only; a time range shows its hours and "Closed" when no reason was given.
    expect(within(list()).getByText('Tue 15 Dec · 14:00–17:00')).toBeInTheDocument()
    expect(within(list()).getByText('Customers see: Closed')).toBeInTheDocument()
    expect(within(list()).queryByText(/Old/)).toBeNull()
    expect(await axeViolations(document.body, { page: true })).toEqual([])

    const user = await fillDates('2026-12-20', '2026-12-22')
    expect(screen.getByRole('switch', { name: 'Whole day' })).toHaveAttribute('aria-checked', 'true')
    await user.type(screen.getByLabelText('Reason customers see'), 'Diwali holiday')
    await user.click(screen.getByRole('button', { name: 'Save block' }))
    await waitFor(() => {
      expect(store.add).toHaveBeenCalledWith({
        from: '2026-12-20',
        to: '2026-12-22',
        start: null,
        end: null,
        reason: 'Diwali holiday',
      })
    })
    expect(store.bookingsInside).toHaveBeenCalledWith(
      expect.objectContaining({ from: '2026-12-20', to: '2026-12-22' }),
    )
    expect(within(list()).getByText('Sun 20 Dec – Tue 22 Dec · whole days')).toBeInTheDocument()
    expect(within(list()).getByText('Customers see: Diwali holiday')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Blocked Sun 20 Dec – Tue 22 Dec · whole days.')
    expect(screen.getByRole('button', { name: 'Block dates' })).toHaveFocus()
  })

  it('AC-1: a time range on one day; dates and times are checked before anything is saved', async () => {
    const store = setup(memoryStore([]))
    expect(await screen.findByText('No days off planned.')).toBeInTheDocument()
    const user = await fillDates('2026-12-18', '2026-12-17')
    await user.click(screen.getByRole('button', { name: 'Save block' }))
    expect(screen.getByLabelText('To')).toHaveAccessibleDescription(
      'The last day must be on or after the first.',
    )
    await user.clear(screen.getByLabelText('From'))
    await user.type(screen.getByLabelText('From'), '2026-12-09')
    await user.clear(screen.getByLabelText('To'))
    await user.type(screen.getByLabelText('To'), '2026-12-09')
    await user.click(screen.getByRole('button', { name: 'Save block' }))
    expect(screen.getByLabelText('From')).toHaveAccessibleDescription('Pick today or a later date.')
    await user.clear(screen.getByLabelText('From'))
    await user.type(screen.getByLabelText('From'), '2026-12-17')
    await user.clear(screen.getByLabelText('To'))
    await user.type(screen.getByLabelText('To'), '2026-12-18')
    await user.click(screen.getByRole('switch', { name: 'Whole day' }))
    await user.click(screen.getByRole('button', { name: 'Save block' }))
    expect(screen.getByLabelText('To')).toHaveAccessibleDescription('A time range must be on one day.')
    await user.clear(screen.getByLabelText('To'))
    await user.type(screen.getByLabelText('To'), '2026-12-17')
    await user.clear(screen.getByLabelText('Starts'))
    await user.type(screen.getByLabelText('Starts'), '16:00')
    await user.clear(screen.getByLabelText('Ends'))
    await user.type(screen.getByLabelText('Ends'), '15:00')
    await user.click(screen.getByRole('button', { name: 'Save block' }))
    expect(screen.getByLabelText('Ends')).toHaveAccessibleDescription('The end must be after the start.')
    expect(store.bookingsInside).not.toHaveBeenCalled()
    expect(store.add).not.toHaveBeenCalled()
    await user.clear(screen.getByLabelText('Ends'))
    await user.type(screen.getByLabelText('Ends'), '18:00')
    await user.click(screen.getByRole('button', { name: 'Save block' }))
    await waitFor(() => {
      expect(store.add).toHaveBeenCalledWith({
        from: '2026-12-17',
        to: '2026-12-17',
        start: '16:00',
        end: '18:00',
        reason: '',
      })
    })
    expect(within(list()).getByText('Thu 17 Dec · 16:00–18:00')).toBeInTheDocument()
  })

  it('AC-2: confirmed bookings inside a new block are shown with a warning before it takes effect', async () => {
    const inside: BookingInBlock[] = [
      {
        id: 'bk1',
        date: '2026-12-15',
        start: '13:30',
        minutes: 60,
        customerName: 'Meena',
        services: ['Gold facial'],
      },
    ]
    const store = setup(memoryStore([], inside))
    const user = await fillDates('2026-12-15', '2026-12-15')
    await user.click(screen.getByRole('button', { name: 'Save block' }))
    const warning = await screen.findByRole('alert')
    expect(warning).toHaveTextContent('1 confirmed booking is inside this block.')
    expect(warning).toHaveTextContent('Meena · Tue 15 Dec, 13:30–14:30 · Gold facial')
    expect(warning).toHaveTextContent('Blocking does not cancel it. Contact the customer.')
    expect(store.add).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Block anyway' })).toHaveFocus()

    // Go back: nothing saved, the form is still filled in, focus is on Save.
    await user.click(screen.getByRole('button', { name: 'Go back' }))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByRole('button', { name: 'Save block' })).toHaveFocus()
    expect(screen.getByLabelText('From')).toHaveValue('2026-12-15')
    expect(store.add).not.toHaveBeenCalled()

    // Save again, then Block anyway.
    await user.click(screen.getByRole('button', { name: 'Save block' }))
    await user.click(await screen.findByRole('button', { name: 'Block anyway' }))
    expect(store.add).toHaveBeenCalledTimes(1)
    expect(await axeViolations(document.body, { page: true })).toEqual([])
    await waitFor(() => {
      expect(within(list()).getByText('Tue 15 Dec · whole day')).toBeInTheDocument()
    })
  })

  it('AC-2: if the bookings cannot be checked, the block is not saved', async () => {
    const store = memoryStore([])
    vi.mocked(store.bookingsInside).mockRejectedValue(new Error('offline'))
    setup(store)
    const user = await fillDates('2026-12-15', '2026-12-15')
    await user.click(screen.getByRole('button', { name: 'Save block' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Couldn't check for bookings, so nothing was blocked. Check your connection and try again.",
    )
    expect(store.add).not.toHaveBeenCalled()
  })

  it('AC-2: while bookings are checked the form is locked, and a check that returns after leaving saves nothing', async () => {
    const store = memoryStore([])
    let answer: (found: BookingInBlock[]) => void = () => undefined
    vi.mocked(store.bookingsInside).mockImplementation(
      () =>
        new Promise((resolve) => {
          answer = resolve
        }),
    )
    setup(store)
    const user = await fillDates('2026-12-15', '2026-12-15')
    await user.click(screen.getByRole('button', { name: 'Save block' }))
    // Nothing that was checked can change while the check runs.
    expect(screen.getByLabelText('From', { selector: 'input' })).toBeDisabled()
    expect(screen.getByLabelText('To', { selector: 'input' })).toBeDisabled()
    expect(screen.getByRole('switch', { name: 'Whole day' })).toBeDisabled()
    expect(screen.getByLabelText('Reason customers see')).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
    // She leaves the screen; the answer comes back afterwards and must not save anything.
    cleanup()
    answer([])
    await new Promise((r) => setTimeout(r, 0))
    expect(store.add).not.toHaveBeenCalled()
  })

  it('AC-2: "Block anyway" saves exactly the block that was checked', async () => {
    const inside: BookingInBlock[] = [
      { id: 'bk1', date: '2026-12-15', start: '10:00', minutes: 30, customerName: 'Meena', services: [] },
    ]
    const store = setup(memoryStore([], inside))
    const user = await fillDates('2026-12-15', '2026-12-15')
    await user.click(screen.getByRole('button', { name: 'Save block' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Meena · Tue 15 Dec, 10:00–10:30')
    expect(screen.getByLabelText('To', { selector: 'input' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Block anyway' }))
    expect(store.add).toHaveBeenCalledWith({
      from: '2026-12-15',
      to: '2026-12-15',
      start: null,
      end: null,
      reason: '',
    })
    // Opening the form again starts clean: no old warning.
    await user.click(await screen.findByRole('button', { name: 'Block dates' }))
    expect(screen.queryByRole('button', { name: 'Block anyway' })).toBeNull()
    expect(screen.getByLabelText('To', { selector: 'input' })).toBeEnabled()
  })

  it('a block can be removed; a refused save is reported; a load failure can be retried', async () => {
    const store = setup()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Remove Tue 15 Dec · 14:00–17:00' }))
    expect(store.remove).toHaveBeenCalledWith('w')
    await waitFor(() => {
      expect(screen.getByText('No days off planned.')).toBeInTheDocument()
    })
    expect(screen.getByRole('status')).toHaveTextContent('Removed Tue 15 Dec · 14:00–17:00.')

    vi.mocked(store.add).mockRejectedValueOnce(new Error('denied'))
    await fillDates('2026-12-20', '2026-12-20')
    await user.type(screen.getByLabelText('Reason customers see'), 'Holiday')
    await user.click(screen.getByRole('button', { name: 'Save block' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Couldn't save the block. Check it and save again.",
    )
    // The form comes back filled in, so nothing has to be typed again.
    expect(screen.getByLabelText('From', { selector: 'input' })).toHaveValue('2026-12-20')
    expect(screen.getByLabelText('Reason customers see')).toHaveValue('Holiday')
    // Editing clears the old refusal.
    await user.type(screen.getByLabelText('Reason customers see'), '!')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('a load failure can be retried', async () => {
    const store = memoryStore()
    let calls = 0
    vi.mocked(store.watch).mockImplementation((cb, onError) => {
      if (calls++ === 0) onError()
      else cb([])
      return () => undefined
    })
    setup(store)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('No days off planned.')).toBeInTheDocument()
  })

  it('Days off leads back to the hours', async () => {
    setup()
    expect(await screen.findByRole('link', { name: 'Back to hours' })).toHaveAttribute(
      'href',
      '/owner/settings/hours',
    )
  })
})

describe('offline: no days off from the phone cache is not an answer (CX-013)', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it('offline: says the days off could not load, never "No days off planned.", until the server answers', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const store = memoryStore()
    let listener: ((b: Block[], meta?: { fromCache: boolean }) => void) | undefined
    store.watch = vi.fn((cb: (b: Block[], meta?: { fromCache: boolean }) => void) => {
      listener = cb
      cb([], { fromCache: true })
      return () => undefined
    })
    setup(store)
    expect(await screen.findByText("Couldn't load the days off.")).toBeInTheDocument()
    expect(screen.queryByText('No days off planned.')).not.toBeInTheDocument()
    act(() => {
      listener?.([], { fromCache: false })
    })
    expect(await screen.findByText('No days off planned.')).toBeInTheDocument()
  })
})
