// CX-006 AC-1 on screen: dragging the handle moves the before/after comparison exactly with the finger (clamped to the
// photo, nothing animating behind it), and the handle works by keyboard as a WAI-ARIA slider.
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { axeViolations } from '../test/axe'
import { BeforeAfter } from './BeforeAfter'
import type { Pair } from './photos'

const PREVIEW = 'data:image/webp;base64,UklGRgAAAABXRUJQ'
const shot = (side: string) => ({
  preview: PREVIEW,
  files: [360, 720].map((w) => ({ width: w, src: `/gallery/pair-1-${side}-${String(w)}-abc.webp` })),
})
const PAIR: Pair = {
  id: 'pair-1',
  alt: 'Bridal look',
  category: 'Bridal',
  width: 3000,
  height: 4000,
  before: shot('before'),
  after: shot('after'),
}

/** The card is 200 px wide from x = 0 (jsdom has no layout). */
function show() {
  const view = render(<BeforeAfter pair={PAIR} />)
  const area = screen.getByTestId('compare-area')
  area.getBoundingClientRect = () => ({
    left: 0,
    top: 0,
    width: 200,
    height: 260,
    right: 200,
    bottom: 260,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  })
  return { ...view, area }
}
const slider = () => screen.getByRole('slider', { name: 'Before and after: Bridal look' })
const value = () => Number(slider().getAttribute('aria-valuenow'))
const clip = () => screen.getByTestId('before-layer').style.clipPath.replaceAll('0px', '0')
const handleAt = () => screen.getByTestId('handle').style.left
const press = (el: Element, x: number, init: Partial<PointerEventInit> = {}) =>
  fireEvent.pointerDown(el, { pointerId: 1, clientX: x, clientY: 100, isPrimary: true, button: 0, ...init })
const move = (el: Element, x: number, id = 1) =>
  fireEvent.pointerMove(el, { pointerId: id, clientX: x, clientY: 100 })
const lift = (el: Element, x: number) => fireEvent.pointerUp(el, { pointerId: 1, clientX: x, clientY: 100 })

describe('CX-006 before and after slider', () => {
  it('AC-1: starts in the middle, as a named slider showing both photos', () => {
    show()
    expect(value()).toBe(50)
    expect(slider()).toHaveAttribute('aria-valuemin', '0')
    expect(slider()).toHaveAttribute('aria-valuemax', '100')
    expect(slider()).toHaveAttribute('aria-valuetext', '50% before')
    expect(screen.getByRole('img', { name: 'Bridal look, before' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Bridal look, after' })).toBeInTheDocument()
    expect(clip()).toBe('inset(0 50% 0 0)')
    expect(handleAt()).toBe('50%')
  })

  it('AC-1: pressing on the photo brings the handle there, and it follows every move of the finger exactly', () => {
    const { area } = show()
    press(area, 50)
    expect(value()).toBe(25)
    for (const x of [60, 81, 120, 173, 150]) {
      move(area, x)
      expect(value()).toBe(Math.round(x / 2))
      expect(clip()).toBe(`inset(0 ${String(100 - x / 2)}% 0 0)`)
      expect(handleAt()).toBe(`${String(x / 2)}%`)
    }
    lift(area, 150)
    move(area, 30)
    expect(value()).toBe(75)
  })

  it('AC-1: a finger scrolling the page past the photo does not move the handle', () => {
    const { area } = show()
    press(area, 60, { pointerType: 'touch' })
    expect(value()).toBe(50)
    fireEvent.pointerMove(area, { pointerId: 1, clientX: 62, clientY: 140 })
    fireEvent.pointerMove(area, { pointerId: 1, clientX: 70, clientY: 220 })
    fireEvent.pointerCancel(area, { pointerId: 1 })
    expect(value()).toBe(50)
  })

  it('AC-1: a finger drags once it moves sideways, then follows it exactly; a tap moves the handle there', () => {
    const { area } = show()
    press(area, 40, { pointerType: 'touch' })
    move(area, 46)
    expect(value()).toBe(50)
    for (const x of [120, 160, 31]) {
      move(area, x)
      expect(value()).toBe(Math.round(x / 2))
      expect(handleAt()).toBe(`${String(x / 2)}%`)
    }
    lift(area, 31)
    press(area, 170, { pointerType: 'touch' })
    lift(area, 170)
    expect(value()).toBe(85)
  })

  it('AC-1: pressing the grip off-centre does not make the handle jump; it moves with the finger from there', () => {
    const { area } = show()
    press(screen.getByTestId('grip'), 108)
    expect(value()).toBe(50)
    move(area, 128)
    expect(value()).toBe(60)
  })

  it('AC-1: if the browser takes the pointer away, the drag ends', () => {
    const { area } = show()
    press(area, 50)
    fireEvent.lostPointerCapture(area, { pointerId: 1 })
    move(area, 150)
    expect(value()).toBe(25)
  })

  it('AC-1: a finger drag keeps going when the photo under the finger hands its capture to the card', () => {
    // A touch press is captured by the photo under the finger; when the card takes the pointer, that photo's
    // lostpointercapture bubbles up to the card. It must not end her drag (it did on Android Chrome).
    const { area } = show()
    const photo = screen.getByRole('img', { name: 'Bridal look, after' })
    press(photo, 40, { pointerType: 'touch' })
    move(area, 70)
    fireEvent.lostPointerCapture(photo, { pointerId: 1 })
    move(area, 100)
    expect(value()).toBe(50)
    move(area, 140)
    expect(value()).toBe(70)
  })

  it('AC-1: at the ends the grip stays inside the photo, so it and its focus ring are never cut off', () => {
    show()
    expect(screen.getByTestId('grip').style.left).toMatch(
      /^clamp\(calc\(var\(--tap\) \/ 2 \+ var\(--space-2\)\), 50%,/,
    )
  })

  it('AC-1: it stops at the edges of the photo', () => {
    const { area } = show()
    press(area, 100)
    move(area, -40)
    expect(value()).toBe(0)
    move(area, 999)
    expect(value()).toBe(100)
  })

  it('AC-1: nothing animates behind the finger, so the comparison never lags', () => {
    show()
    for (const id of ['before-layer', 'handle']) {
      expect(screen.getByTestId(id).className).not.toMatch(/transition/)
    }
  })

  it('AC-1: a second finger or a right-click does not move it', () => {
    const { area } = show()
    press(area, 20, { isPrimary: false, pointerId: 2 })
    move(area, 40, 2)
    press(area, 20, { pointerType: 'mouse', button: 2 })
    expect(value()).toBe(50)
  })

  it('AC-1: works by keyboard — arrows by 5, Page Up/Down by 10, Home and End to the ends', async () => {
    show()
    slider().focus()
    await userEvent.keyboard('{ArrowRight}')
    expect(value()).toBe(55)
    await userEvent.keyboard('{ArrowUp}')
    expect(value()).toBe(60)
    await userEvent.keyboard('{ArrowLeft}{ArrowLeft}{ArrowDown}')
    expect(value()).toBe(45)
    await userEvent.keyboard('{PageUp}')
    expect(value()).toBe(55)
    await userEvent.keyboard('{PageDown}{PageDown}')
    expect(value()).toBe(35)
    await userEvent.keyboard('{Home}')
    expect(value()).toBe(0)
    expect(slider()).toHaveAttribute('aria-valuetext', '0% before')
    await userEvent.keyboard('{ArrowLeft}')
    expect(value()).toBe(0)
    await userEvent.keyboard('{End}')
    expect(value()).toBe(100)
    expect(clip()).toBe('inset(0 0% 0 0)')
  })

  it('AC-1: the keys it uses do not also scroll the page', () => {
    show()
    for (const key of ['ArrowRight', 'ArrowDown', 'PageUp', 'Home', 'End']) {
      expect(fireEvent.keyDown(slider(), { key })).toBe(false)
    }
    expect(fireEvent.keyDown(slider(), { key: 'Tab' })).toBe(true)
  })

  it('AC-1: the photos keep their space and fade in over the preview', () => {
    show()
    const after = screen.getByRole('img', { name: 'Bridal look, after' })
    expect(screen.getByTestId('compare-area').style.aspectRatio).toBe('3000 / 4000')
    expect(after).toHaveClass('opacity-0')
    expect(screen.getAllByTestId('compare-area')[0].querySelectorAll('.blur-md')).toHaveLength(2)
    fireEvent.load(after)
    fireEvent.load(after) // the browser picked another size: still one side
    expect(after).toHaveClass('opacity-0')
    fireEvent.load(screen.getByRole('img', { name: 'Bridal look, before' }))
    expect(after).toHaveClass('opacity-100')
    // the blurred previews are gone once both photos are there (nothing to repaint while dragging)
    expect(screen.getByTestId('compare-area').querySelectorAll('.blur-md')).toHaveLength(0)
    expect(after.getAttribute('srcset')).toContain('/gallery/pair-1-after-360-abc.webp 360w')
  })

  it('AC-1: if a photo fails, the card says so and can try again', async () => {
    show()
    fireEvent.error(screen.getByRole('img', { name: 'Bridal look, before' }))
    expect(screen.getByText("Couldn't load")).toBeInTheDocument()
    expect(screen.queryByRole('slider')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(slider()).toBeInTheDocument()
  })

  it('AC-1: has no accessibility violations', async () => {
    const { container } = show()
    expect(await axeViolations(container)).toEqual([])
  })
})
