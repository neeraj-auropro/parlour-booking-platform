// LNG-002 group D: the gallery (chips, grid, tile error, before/after slider, photo viewer) in Telugu. Photo alt texts
// and categories come from web-ui/gallery/photos.json, placeholder data the owner will replace with her photos
// (C-008): like owner content they are shown as written.
import { fireEvent, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { translate } from '../i18n/catalogue'
import { englishLeft, renderInLanguage } from '../test/telugu'
import { Gallery } from './Gallery'
import type { Pair, Photo } from './photos'

const PREVIEW = 'data:image/webp;base64,UklGRgAAAABXRUJQ'
const files = (name: string) =>
  [360, 720].map((w) => ({ width: w, src: `/gallery/${name}-${String(w)}-abc.webp` }))

function photo(n: number, category: string): Photo {
  return {
    id: `p${String(n)}`,
    alt: `Placeholder photo ${String(n)} (${category.toLowerCase()})`,
    category,
    width: 1600,
    height: 2000,
    preview: PREVIEW,
    files: files(`p${String(n)}`),
  }
}
const PHOTOS = [photo(1, 'Bridal'), photo(2, 'Hair'), photo(3, 'Bridal')]
const PAIR: Pair = {
  id: 'pair-1',
  alt: 'Placeholder bridal look 1',
  category: 'Bridal',
  width: 3000,
  height: 4000,
  before: { preview: PREVIEW, files: files('pair-1-before') },
  after: { preview: PREVIEW, files: files('pair-1-after') },
}
/** photos.json data, shown as written (AC-2). */
const DATA = [...PHOTOS.map((p) => p.alt), PAIR.alt, 'Bridal', 'Hair']

type Key = Parameters<typeof translate>[1]
const te = (k: Key, p?: Record<string, string | number>) => translate('te', k, p)

function show(photos: Photo[] = PHOTOS, pairs: Pair[] = [PAIR]) {
  const router = createMemoryRouter(
    [
      { path: '/menu', element: <p>Menu</p> },
      { path: '/gallery', element: <Gallery photos={photos} pairs={pairs} /> },
    ],
    { initialEntries: ['/gallery'] },
  )
  return renderInLanguage('te', <RouterProvider router={router} />)
}

beforeEach(() => {
  localStorage.clear()
})
afterEach(() => {
  document.body.innerHTML = ''
})

describe('LNG-002 gallery in Telugu', () => {
  it('AC-1: the gallery, its chips, grid and before/after slider are in Telugu; nothing English is left', () => {
    const { container } = show()
    expect(screen.getByRole('heading', { level: 1, name: te('nav.gallery') })).toBeInTheDocument()
    const chips = screen.getByRole('group', { name: te('gallery.categoriesLabel') })
    expect(within(chips).getByRole('button', { name: te('gallery.filter.all') })).toBeInTheDocument()
    expect(within(chips).getByRole('button', { name: te('gallery.filter.beforeAfter') })).toBeInTheDocument()
    const grid = screen.getByRole('list', { name: te('gallery.photosLabel') })
    expect(
      within(grid)
        .getAllByRole('button')
        .map((b) => b.getAttribute('aria-label')),
    ).toEqual(PHOTOS.map((p) => te('gallery.openLabel', { alt: p.alt })))
    expect(screen.getByRole('heading', { level: 2, name: te('gallery.pairs.title') })).toBeInTheDocument()
    const slider = screen.getByRole('slider', { name: te('gallery.pair.sliderLabel', { alt: PAIR.alt }) })
    expect(slider).toHaveAttribute('aria-valuetext', te('gallery.pair.valueText', { value: 50 }))
    expect(screen.getByText(te('gallery.pair.before'))).toBeInTheDocument()
    expect(screen.getByText(te('gallery.pair.after'))).toBeInTheDocument()
    expect(
      screen.getByRole('img', { name: te('gallery.pair.beforeAlt', { alt: PAIR.alt }) }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('img', { name: te('gallery.pair.afterAlt', { alt: PAIR.alt }) }),
    ).toBeInTheDocument()
    expect(englishLeft(container, DATA)).toEqual([])
  })

  it('AC-1: a photo or pair that fails to load says so in Telugu, with Try again', () => {
    const { container } = show()
    const grid = screen.getByRole('list', { name: te('gallery.photosLabel') })
    fireEvent.error(within(grid).getAllByRole('img', { hidden: true })[0])
    fireEvent.error(screen.getByRole('img', { name: te('gallery.pair.afterAlt', { alt: PAIR.alt }) }))
    expect(screen.getAllByText(te('gallery.loadFailed'))).toHaveLength(2)
    expect(screen.getAllByRole('button', { name: te('common.retry') })).toHaveLength(2)
    expect(englishLeft(container, DATA)).toEqual([])
  })

  it('AC-1: the full-screen viewer is in Telugu: its name, counter, buttons and a failed photo', async () => {
    show()
    const grid = screen.getByRole('list', { name: te('gallery.photosLabel') })
    await userEvent.setup().click(within(grid).getAllByRole('button')[1])
    const viewer = screen.getByRole('dialog', { name: te('gallery.viewer.label', { index: 2, total: 3 }) })
    expect(
      within(viewer).getByText(te('gallery.viewer.announce', { index: 2, total: 3, alt: PHOTOS[1].alt })),
    ).toBeInTheDocument()
    expect(within(viewer).getByText(te('gallery.viewer.counter', { index: 2, total: 3 }))).toBeInTheDocument()
    expect(within(viewer).getByRole('button', { name: te('common.closeLabel') })).toBeInTheDocument()
    expect(within(viewer).getByRole('button', { name: te('gallery.viewer.prevLabel') })).toBeInTheDocument()
    expect(within(viewer).getByRole('button', { name: te('gallery.viewer.nextLabel') })).toBeInTheDocument()
    const current = within(viewer)
      .getAllByTestId('viewer-slide')
      .find((s) => s.dataset.photo === PHOTOS[1].id)
    if (!current) throw new Error('no current slide')
    fireEvent.error(within(current).getByRole('img'))
    expect(within(viewer).getByText(te('gallery.viewer.loadFailed'))).toBeInTheDocument()
    expect(englishLeft(viewer, DATA)).toEqual([])
  })

  it('AC-1: with no photos yet, the empty gallery is in Telugu', () => {
    const { container } = show([], [])
    expect(screen.getByRole('heading', { name: te('gallery.empty.title') })).toBeInTheDocument()
    expect(screen.getByText(te('gallery.empty.text'))).toBeInTheDocument()
    expect(screen.getByRole('link', { name: te('gallery.empty.seeServices') })).toHaveAttribute(
      'href',
      '/menu',
    )
    expect(englishLeft(container)).toEqual([])
  })

  it('AC-2: photo descriptions and categories from photos.json are shown as written', () => {
    show()
    const chips = screen.getByRole('group', { name: te('gallery.categoriesLabel') })
    expect(within(chips).getByRole('button', { name: 'Bridal' })).toBeInTheDocument()
    expect(within(chips).getByRole('button', { name: 'Hair' })).toBeInTheDocument()
    for (const p of PHOTOS) expect(screen.getByRole('img', { name: p.alt, hidden: true })).toBeInTheDocument()
    expect(screen.getByText(PAIR.alt, { selector: 'figcaption' })).toBeInTheDocument()
  })
})
