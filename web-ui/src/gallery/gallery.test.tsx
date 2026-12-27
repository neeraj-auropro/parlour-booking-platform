// CX-005 on screen: the gallery grid loads progressively (preview first, image fades in), a tap opens the photo
// full screen, and it can be swiped, stepped with keys or buttons and closed (AC-1); every image is offered as a
// set of compressed sizes for the browser to choose from, never one big file (V-1).
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it } from 'vitest'
import { axeViolations } from '../test/axe'
import { Gallery } from './Gallery'
import type { Pair, Photo } from './photos'

const PREVIEW = 'data:image/webp;base64,UklGRgAAAABXRUJQ'

function photo(n: number, category = 'Bridal'): Photo {
  return {
    id: `p${String(n)}`,
    alt: `Sample photo ${String(n)}`,
    category,
    width: 1600,
    height: 2000,
    preview: PREVIEW,
    files: [360, 720, 1080, 1600].map((w) => ({
      width: w,
      src: `/gallery/p${String(n)}-${String(w)}-abc.webp`,
    })),
  }
}

const PHOTOS = [photo(1), photo(2, 'Hair'), photo(3), photo(4, 'Hair'), photo(5), photo(6)]

let router: ReturnType<typeof createMemoryRouter>

function show(photos: Photo[] = PHOTOS, pairs: Pair[] = []) {
  router = createMemoryRouter(
    [
      { path: '/', element: <p>Home</p> },
      {
        path: '/gallery',
        element: (
          <main>
            <Gallery photos={photos} pairs={pairs} />
          </main>
        ),
      },
    ],
    { initialEntries: ['/', '/gallery'], initialIndex: 1 },
  )
  return render(<RouterProvider router={router} />)
}

const tiles = () => within(screen.getByRole('list', { name: 'Photos' })).getAllByRole('listitem')
const tileImage = (n: number) => within(tiles()[n]).getByRole('img', { hidden: true })
const viewer = () => screen.getByRole('dialog')

/** A finger (or mouse) drag across the viewer: down at `from`, move to `to`, up. */
function drag(from: number, to: number) {
  const stage = screen.getByTestId('viewer-stage')
  fireEvent.pointerDown(stage, { pointerId: 1, clientX: from, clientY: 300, isPrimary: true })
  fireEvent.pointerMove(stage, { pointerId: 1, clientX: (from + to) / 2, clientY: 300, isPrimary: true })
  fireEvent.pointerMove(stage, { pointerId: 1, clientX: to, clientY: 300, isPrimary: true })
  fireEvent.pointerUp(stage, { pointerId: 1, clientX: to, clientY: 300, isPrimary: true })
}

describe('CX-005 gallery grid', () => {
  it('AC-1: shows every photo as a tile with its description, in order', () => {
    show()
    expect(screen.getByRole('heading', { level: 1, name: 'Gallery' })).toBeInTheDocument()
    expect(tiles()).toHaveLength(6)
    expect(tiles().map((t) => within(t).getByRole('button').getAttribute('aria-label'))).toEqual(
      PHOTOS.map((p) => `Open ${p.alt}`),
    )
  })

  it('AC-1: loads progressively — the blurred preview shows at once, the photo fades in when it has loaded', () => {
    show()
    const tile = tiles()[0]
    expect(tile).toHaveAttribute('data-state', 'loading')
    expect(within(tile).getByTestId('preview')).toHaveStyle({ backgroundImage: `url("${PREVIEW}")` })
    const img = tileImage(0)
    expect(img).toHaveClass('opacity-0')
    fireEvent.load(img)
    expect(tile).toHaveAttribute('data-state', 'loaded')
    expect(img).toHaveClass('opacity-100')
  })

  it('AC-1: the first four photos load at once, the rest only when scrolled near', () => {
    show()
    const loading = tiles().map((_, i) => tileImage(i).getAttribute('loading'))
    expect(loading).toEqual(['eager', 'eager', 'eager', 'eager', 'lazy', 'lazy'])
    tiles().forEach((_, i) => {
      expect(tileImage(i)).toHaveAttribute('decoding', 'async')
    })
  })

  it('AC-1: each tile keeps its square before the photo arrives, so nothing shifts', () => {
    show()
    tiles().forEach((t) => {
      expect(t.firstElementChild).toHaveClass('aspect-square')
    })
  })

  it('AC-1: a photo that fails to load says so on its tile and can be tried again', async () => {
    show()
    fireEvent.error(tileImage(1))
    const tile = tiles()[1]
    expect(tile).toHaveAttribute('data-state', 'error')
    expect(within(tile).getByText("Couldn't load")).toBeInTheDocument()
    await userEvent.click(within(tile).getByRole('button', { name: 'Try again' }))
    expect(tiles()[1]).toHaveAttribute('data-state', 'loading')
    expect(tileImage(1)).toBeInTheDocument()
  })

  it('AC-1: category chips filter the photos; All shows them all again', async () => {
    show()
    const chips = screen.getByRole('group', { name: 'Categories' })
    expect(
      within(chips)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['All', 'Bridal', 'Hair'])
    await userEvent.click(within(chips).getByRole('button', { name: 'Hair' }))
    expect(within(chips).getByRole('button', { name: 'Hair' })).toHaveAttribute('aria-pressed', 'true')
    expect(tiles()).toHaveLength(2)
    await userEvent.click(within(chips).getByRole('button', { name: 'All' }))
    expect(tiles()).toHaveLength(6)
  })

  it('AC-1: with one category there are no chips', () => {
    show([photo(1), photo(2)])
    expect(screen.queryByRole('group', { name: 'Categories' })).not.toBeInTheDocument()
  })

  it('AC-1: with no photos yet, says so and points to the menu', () => {
    show([])
    expect(screen.getByRole('heading', { name: 'Photos coming soon' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'See services' })).toHaveAttribute('href', '/menu')
  })

  it('AC-1: the grid has no accessibility violations', async () => {
    const { container } = show()
    expect(await axeViolations(container)).toEqual([])
  })
})

describe('CX-005 full-screen viewer', () => {
  it('AC-1: a tap opens the photo full screen, labelled with its place in the gallery', async () => {
    show()
    await userEvent.click(within(tiles()[2]).getByRole('button'))
    expect(viewer()).toHaveAccessibleName('Photo 3 of 6')
    expect(viewer()).toHaveAttribute('aria-modal', 'true')
    expect(within(viewer()).getByRole('img', { name: 'Sample photo 3' })).toBeInTheDocument()
    expect(screen.getByText('3 / 6')).toBeInTheDocument()
  })

  it('AC-1: swiping left shows the next photo, swiping right the previous one', async () => {
    show()
    await userEvent.click(within(tiles()[2]).getByRole('button'))
    drag(300, 80)
    expect(viewer()).toHaveAccessibleName('Photo 4 of 6')
    drag(80, 300)
    drag(80, 300)
    expect(viewer()).toHaveAccessibleName('Photo 2 of 6')
  })

  it('AC-1: a small drag does not change the photo', async () => {
    show()
    await userEvent.click(within(tiles()[2]).getByRole('button'))
    drag(200, 180)
    expect(viewer()).toHaveAccessibleName('Photo 3 of 6')
  })

  it('AC-1: it stops at the first and the last photo', async () => {
    show()
    await userEvent.click(within(tiles()[0]).getByRole('button'))
    expect(screen.getByRole('button', { name: 'Previous photo' })).toHaveAttribute('aria-disabled', 'true')
    await userEvent.click(screen.getByRole('button', { name: 'Previous photo' }))
    drag(80, 300)
    expect(viewer()).toHaveAccessibleName('Photo 1 of 6')
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    await userEvent.click(within(tiles()[5]).getByRole('button'))
    expect(screen.getByRole('button', { name: 'Next photo' })).toHaveAttribute('aria-disabled', 'true')
    await userEvent.click(screen.getByRole('button', { name: 'Next photo' }))
    drag(300, 80)
    expect(viewer()).toHaveAccessibleName('Photo 6 of 6')
  })

  it('AC-1: arrow keys and the ‹ › buttons step through the photos', async () => {
    show()
    await userEvent.click(within(tiles()[0]).getByRole('button'))
    await userEvent.keyboard('{ArrowRight}')
    expect(viewer()).toHaveAccessibleName('Photo 2 of 6')
    await userEvent.click(screen.getByRole('button', { name: 'Next photo' }))
    expect(viewer()).toHaveAccessibleName('Photo 3 of 6')
    await userEvent.keyboard('{ArrowLeft}')
    await userEvent.click(screen.getByRole('button', { name: 'Previous photo' }))
    expect(viewer()).toHaveAccessibleName('Photo 1 of 6')
  })

  it('AC-1: at the last photo, focus stays on the Next button inside the viewer', async () => {
    show()
    await userEvent.click(within(tiles()[4]).getByRole('button'))
    const next = screen.getByRole('button', { name: 'Next photo' })
    next.focus()
    await userEvent.keyboard('{Enter}')
    expect(viewer()).toHaveAccessibleName('Photo 6 of 6')
    expect(next).toHaveFocus()
  })

  it('AC-1: a press on ‹ or › is not captured by the swipe, so the tap reaches the button', async () => {
    show()
    await userEvent.click(within(tiles()[0]).getByRole('button'))
    const captured: Element[] = []
    const stage = screen.getByTestId('viewer-stage')
    stage.setPointerCapture = () => {
      captured.push(stage)
    }
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Next photo' }), {
      pointerId: 2,
      clientX: 340,
      isPrimary: true,
    })
    fireEvent.pointerUp(screen.getByRole('button', { name: 'Next photo' }), {
      pointerId: 2,
      clientX: 340,
      isPrimary: true,
    })
    expect(captured).toEqual([])
    fireEvent.pointerDown(stage, { pointerId: 3, clientX: 200, isPrimary: true })
    expect(captured).toEqual([stage])
  })

  it('AC-1: each new photo is announced to screen readers', async () => {
    show()
    await userEvent.click(within(tiles()[0]).getByRole('button'))
    await userEvent.keyboard('{ArrowRight}')
    expect(viewer().querySelector('[aria-live="polite"]')).toHaveTextContent('Photo 2 of 6: Sample photo 2')
  })

  it('AC-1: arrow keys with Alt, Ctrl or Cmd are left to the browser', async () => {
    show()
    await userEvent.click(within(tiles()[1]).getByRole('button'))
    fireEvent.keyDown(document.body, { key: 'ArrowLeft', altKey: true })
    fireEvent.keyDown(document.body, { key: 'ArrowRight', ctrlKey: true })
    expect(viewer()).toHaveAccessibleName('Photo 2 of 6')
  })

  it("AC-1: the phone's Back closes the viewer and stays on the gallery; × goes back the same way", async () => {
    show()
    await userEvent.click(within(tiles()[1]).getByRole('button'))
    await userEvent.keyboard('{ArrowRight}')
    await act(async () => {
      await router.navigate(-1)
    })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/gallery')
    await userEvent.click(within(tiles()[0]).getByRole('button'))
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/gallery')
  })

  it('AC-1: a full-screen photo that fails to load says so', async () => {
    show()
    await userEvent.click(within(tiles()[0]).getByRole('button'))
    fireEvent.error(within(viewer()).getByRole('img', { name: 'Sample photo 1' }))
    expect(within(viewer()).getByText("Couldn't load this photo.")).toBeInTheDocument()
  })

  it('AC-1: the next and previous photos are already loading, so a swipe never shows a blank', async () => {
    show()
    await userEvent.click(within(tiles()[2]).getByRole('button'))
    const slides = screen.getAllByTestId('viewer-slide')
    expect(slides.map((s) => s.getAttribute('data-photo'))).toEqual(['p2', 'p3', 'p4'])
  })

  it('AC-1: Escape closes the viewer and focus goes to the photo she was looking at', async () => {
    show()
    await userEvent.click(within(tiles()[3]).getByRole('button'))
    await userEvent.keyboard('{ArrowRight}')
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(within(tiles()[4]).getByRole('button')).toHaveFocus()
  })

  it('AC-1: keys work even when focus is outside the viewer (after a touch swipe)', async () => {
    show()
    await userEvent.click(within(tiles()[0]).getByRole('button'))
    ;(document.activeElement as HTMLElement).blur()
    fireEvent.keyDown(document.body, { key: 'ArrowRight' })
    expect(viewer()).toHaveAccessibleName('Photo 2 of 6')
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('AC-1: while open, the page behind cannot be reached or scrolled', async () => {
    show()
    await userEvent.click(within(tiles()[0]).getByRole('button'))
    expect(document.body.style.overflow).toBe('hidden')
    expect(screen.getByRole('list', { name: 'Photos', hidden: true }).closest('[inert]')).not.toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(document.body.style.overflow).toBe('')
  })

  it('AC-1: the viewer has no accessibility violations', async () => {
    show()
    await userEvent.click(within(tiles()[1]).getByRole('button'))
    await act(async () => {
      expect(await axeViolations(viewer())).toEqual([])
    })
  })
})

describe('CX-005 image sizes', () => {
  it('V-1: tiles offer every compressed size with the shown size, so the phone downloads a small one', () => {
    show()
    const img = tileImage(0)
    expect(img).toHaveAttribute(
      'srcset',
      '/gallery/p1-360-abc.webp 360w, /gallery/p1-720-abc.webp 720w, /gallery/p1-1080-abc.webp 1080w, /gallery/p1-1600-abc.webp 1600w',
    )
    expect(img.getAttribute('sizes')).toMatch(/50vw/)
    expect(img.getAttribute('src')).toBe('/gallery/p1-720-abc.webp')
    expect(img).toHaveAttribute('width', '1600')
    expect(img).toHaveAttribute('height', '2000')
  })

  it('V-1: the full-screen photo is sized for the screen width, not the largest file', async () => {
    show()
    await userEvent.click(within(tiles()[0]).getByRole('button'))
    const img = within(viewer()).getByRole('img', { name: 'Sample photo 1' })
    expect(img).toHaveAttribute('sizes', '100vw')
    expect(img.getAttribute('srcset')).toContain('/gallery/p1-360-abc.webp 360w')
    expect(img.getAttribute('src')).toBe('/gallery/p1-1080-abc.webp')
  })

  it('V-1: a photo smaller than the usual sizes offers only what it has', () => {
    const small: Photo = { ...photo(9), width: 500, files: [{ width: 360, src: '/gallery/p9-360-x.webp' }] }
    show([small])
    expect(tileImage(0)).toHaveAttribute('srcset', '/gallery/p9-360-x.webp 360w')
    expect(tileImage(0)).toHaveAttribute('src', '/gallery/p9-360-x.webp')
  })
})

function pair(n: number, category = 'Bridal'): Pair {
  const shot = (side: string) => ({
    preview: PREVIEW,
    files: [{ width: 360, src: `/gallery/q${String(n)}-${side}.webp` }],
  })
  return {
    id: `q${String(n)}`,
    alt: `Look ${String(n)}`,
    category,
    width: 300,
    height: 400,
    before: shot('b'),
    after: shot('a'),
  }
}
const PAIRS = [pair(1), pair(2, 'Hair')]
const comparisons = () => screen.queryAllByRole('slider')

describe('CX-006 before and after in the gallery', () => {
  it('AC-1: the Before / after chip shows only the comparisons', async () => {
    show(PHOTOS, PAIRS)
    const chips = screen.getByRole('group', { name: 'Categories' })
    expect(
      within(chips)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['All', 'Bridal', 'Hair', 'Before / after'])
    await userEvent.click(within(chips).getByRole('button', { name: 'Before / after' }))
    expect(within(chips).getByRole('button', { name: 'Before / after' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.queryByRole('list', { name: 'Photos' })).not.toBeInTheDocument()
    expect(comparisons().map((s) => s.getAttribute('aria-label'))).toEqual([
      'Before and after: Look 1',
      'Before and after: Look 2',
    ])
  })

  it('AC-1: All shows the photos and then a Before & after section', () => {
    show(PHOTOS, PAIRS)
    expect(tiles()).toHaveLength(6)
    expect(screen.getByRole('heading', { level: 2, name: 'Before & after' })).toBeInTheDocument()
    expect(comparisons()).toHaveLength(2)
  })

  it('AC-1: a category shows its photos and its comparisons', async () => {
    show(PHOTOS, PAIRS)
    await userEvent.click(
      within(screen.getByRole('group', { name: 'Categories' })).getByRole('button', { name: 'Hair' }),
    )
    expect(tiles()).toHaveLength(2)
    expect(comparisons().map((s) => s.getAttribute('aria-label'))).toEqual(['Before and after: Look 2'])
  })

  it('AC-1: with no pairs there is no Before / after chip or section', () => {
    show(PHOTOS, [])
    expect(screen.queryByRole('button', { name: 'Before / after' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Before & after' })).not.toBeInTheDocument()
  })

  it('AC-1: with pairs but no photos, the comparisons still show', () => {
    show([], PAIRS)
    expect(comparisons()).toHaveLength(2)
    expect(screen.queryByRole('heading', { name: 'Photos coming soon' })).not.toBeInTheDocument()
  })
})
