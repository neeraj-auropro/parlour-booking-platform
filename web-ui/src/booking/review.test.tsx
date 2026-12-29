import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { routes } from '../app/routes'
import { AuthBackendContext } from '../auth/backend'
import { BellStoreContext, type BellStore } from '../notifications/bellStore'
import { axeViolations } from '../test/axe'
import { fakeAuth } from '../test/fakeAuth'
import type { SavedBooking } from './bookingStore'
import { AlreadyReviewed, ReviewStoreContext, type ReviewStore, type ReviewVisit } from './reviewStore'

const done: SavedBooking = {
  customerId: 'guest-1',
  date: '2026-12-16',
  start: '16:00',
  minutes: 60,
  items: [{ kind: 'service', id: 's5', name: 'Fruit facial', minutes: 60, price: 900 }],
  totalPrice: 900,
  note: '',
  expiryHours: 4,
  status: 'done',
  createdAt: null,
}

/** Her visit as the server has it; `submit` resolves unless told otherwise. */
function reviewStore(visit: ReviewVisit | (() => Promise<ReviewVisit>)) {
  const store = {
    load: vi.fn(typeof visit === 'function' ? visit : () => Promise.resolve(visit)),
    submit: vi.fn<ReviewStore['submit']>(() => Promise.resolve()),
  }
  return store satisfies ReviewStore
}

const quietBell: BellStore = { watch: () => () => undefined, markRead: () => Promise.resolve() }

function setup(store: ReviewStore) {
  const auth = fakeAuth()
  const router = createMemoryRouter(routes, { initialEntries: ['/booking/b1/review'] })
  render(
    <AuthBackendContext.Provider value={auth}>
      <BellStoreContext.Provider value={quietBell}>
        <ReviewStoreContext.Provider value={store}>
          <RouterProvider router={router} />
        </ReviewStoreContext.Provider>
      </BellStoreContext.Provider>
    </AuthBackendContext.Provider>,
  )
  return router
}

describe('leave a review (CX-012)', () => {
  it("AC-1: she rates a Done visit and sends it; it waits for the owner's approval", async () => {
    const store = reviewStore({ booking: done, review: null })
    setup(store)
    expect(await screen.findByRole('heading', { name: 'Leave a review', level: 1 })).toBeInTheDocument()
    expect(await screen.findByText('Wed 16 Dec · 4:00 PM')).toBeInTheDocument()
    expect(screen.getByText('Fruit facial')).toBeInTheDocument()
    expect(store.load).toHaveBeenCalledWith('b1')
    expect(await axeViolations(document.body, { page: true })).toEqual([])

    // A rating is required.
    await userEvent.click(screen.getByRole('button', { name: 'Send review' }))
    // The missing rating is announced and tied to the stars (one group, named once).
    expect(await screen.findByRole('alert')).toHaveTextContent('Choose a rating')
    expect(store.submit).not.toHaveBeenCalled()
    const stars = screen.getByRole('radiogroup', { name: 'Your rating' })
    expect(stars).toHaveAttribute('aria-invalid', 'true')
    expect(stars).toHaveAccessibleDescription('Choose a rating')
    expect(screen.queryByRole('group', { name: 'Your rating' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('radio', { name: '4 stars' }))
    const comment = screen.getByRole('textbox', { name: 'Your comment (optional)' })
    expect(comment).toHaveAttribute('maxlength', '500')
    await userEvent.type(comment, '  Lovely, very gentle.  ')
    await userEvent.click(screen.getByRole('button', { name: 'Send review' }))

    await waitFor(() => {
      expect(store.submit).toHaveBeenCalledWith('b1', 'guest-1', 4, 'Lovely, very gentle.')
    })
    expect(await screen.findByRole('heading', { name: 'Thank you!' })).toBeInTheDocument()
    expect(
      screen.getByText(
        "Your review shows on the parlour's page, with your first name, once she approves it.",
      ),
    ).toBeInTheDocument()
    expect(screen.getByLabelText('4 out of 5 stars')).toBeInTheDocument()
    expect(screen.getByText('Lovely, very gentle.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to your booking' })).toHaveAttribute('href', '/booking/b1')
    expect(screen.queryByRole('button', { name: 'Send review' })).not.toBeInTheDocument()
    expect(await axeViolations(document.body, { page: true })).toEqual([])
  })

  it('AC-1: a visit that is not done yet (or not hers) cannot be reviewed', async () => {
    setup(reviewStore({ booking: { ...done, status: 'confirmed' }, review: null }))
    expect(
      await screen.findByRole('heading', { name: "You can review this visit once it's done" }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Send review' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to your booking' })).toHaveAttribute('href', '/booking/b1')
  })

  it("AC-1: a booking that doesn't exist or isn't hers shows the same, with nothing to send", async () => {
    setup(reviewStore({ booking: null, review: null }))
    expect(
      await screen.findByRole('heading', { name: "You can review this visit once it's done" }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument()
  })

  it('AC-1: loading, then a failed load can be retried', async () => {
    // Failing before the screen has asked would be lost; fail loudly instead of waiting for an answer that never comes.
    let fail: (e: Error) => void = () => {
      throw new Error('fail() before the screen called load()')
    }
    const store = reviewStore({ booking: done, review: null })
    store.load.mockImplementationOnce(
      () =>
        new Promise<ReviewVisit>((_, reject) => {
          fail = reject
        }),
    )
    setup(store)
    expect(await screen.findByLabelText('Loading your visit')).toBeInTheDocument()
    // The loading state can show before React has run the effect that loads, so wait for the call first.
    await waitFor(() => {
      expect(store.load).toHaveBeenCalled()
    })
    fail(new Error('offline'))
    expect(await screen.findByText("Couldn't load your visit. Check your connection.")).toBeInTheDocument()
    expect(await axeViolations(document.body, { page: true })).toEqual([])
    await userEvent.click(screen.getByRole('button', { name: /try again/i }))
    expect(await screen.findByRole('radiogroup', { name: 'Your rating' })).toBeInTheDocument()
  })

  it('AC-1: if sending fails she is told, and her rating and comment stay to send again', async () => {
    const store = reviewStore({ booking: done, review: null })
    store.submit.mockRejectedValueOnce(new Error('offline'))
    setup(store)
    await userEvent.click(await screen.findByRole('radio', { name: '5 stars' }))
    await userEvent.type(screen.getByRole('textbox', { name: 'Your comment (optional)' }), 'Great')
    await userEvent.click(screen.getByRole('button', { name: 'Send review' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Couldn't send your review. Check your connection and try again.",
    )
    expect(screen.getByRole('radio', { name: '5 stars' })).toBeChecked()
    expect(screen.getByRole('textbox', { name: 'Your comment (optional)' })).toHaveValue('Great')
    await userEvent.click(screen.getByRole('button', { name: 'Send review' }))
    expect(await screen.findByRole('heading', { name: 'Thank you!' })).toBeInTheDocument()
    expect(store.submit).toHaveBeenCalledTimes(2)
  })

  it('V-1: a visit she has already reviewed shows her review, not a second form', async () => {
    setup(reviewStore({ booking: done, review: { rating: 3, comment: 'A bit of a wait.', approved: false } }))
    expect(await screen.findByRole('heading', { name: 'Thank you!' })).toBeInTheDocument()
    expect(screen.getByLabelText('3 out of 5 stars')).toBeInTheDocument()
    expect(screen.getByText('A bit of a wait.')).toBeInTheDocument()
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Send review' })).not.toBeInTheDocument()
  })

  it('V-1: once the owner approves it, her review says it is on the parlour page', async () => {
    setup(reviewStore({ booking: done, review: { rating: 5, comment: '', approved: true } }))
    expect(await screen.findByText("Your review is on the parlour's page.")).toBeInTheDocument()
  })

  it('V-1: if the visit was reviewed meanwhile (another phone), sending shows that review instead of an error', async () => {
    const store = reviewStore({ booking: done, review: null })
    store.submit.mockRejectedValueOnce(new AlreadyReviewed())
    setup(store)
    await userEvent.click(await screen.findByRole('radio', { name: '2 stars' }))
    store.load.mockResolvedValueOnce({
      booking: done,
      review: { rating: 5, comment: 'Sent first', approved: false },
    })
    await userEvent.click(screen.getByRole('button', { name: 'Send review' }))
    expect(await screen.findByText("You've already reviewed this visit.")).toBeInTheDocument()
    expect(screen.getByText('Sent first')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Send review' })).not.toBeInTheDocument()
  })

  it('V-1: sending twice quickly sends once', async () => {
    let finish: () => void = () => undefined
    const store = reviewStore({ booking: done, review: null })
    store.submit.mockImplementationOnce(
      () =>
        new Promise<void>((r) => {
          finish = r
        }),
    )
    setup(store)
    await userEvent.click(await screen.findByRole('radio', { name: '4 stars' }))
    const send = screen.getByRole('button', { name: 'Send review' })
    await userEvent.click(send)
    await userEvent.click(send)
    expect(store.submit).toHaveBeenCalledTimes(1)
    finish()
    expect(await screen.findByRole('heading', { name: 'Thank you!' })).toBeInTheDocument()
  })
})
