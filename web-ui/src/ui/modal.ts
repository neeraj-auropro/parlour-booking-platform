import { useEffect, type KeyboardEvent, type RefObject } from 'react'

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/** Where focus goes when the element that opened the dialog has gone (e.g. its row was removed). */
function fallbackFocus(): HTMLElement {
  const main = document.querySelector<HTMLElement>('main, [role="main"]')
  if (!main) return document.body
  if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1')
  return main
}

/**
 * While `open`: `host` is attached to <body>, everything else on the page is `inert` and does not scroll, and focus
 * starts on the first control in `panel`. On close focus returns to the opener, or to the page's main region if the
 * opener is gone. Shared by Dialog and the full-screen photo viewer (CX-005).
 */
export function useModal(open: boolean, host: HTMLElement, panel: RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!open) return
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    document.body.appendChild(host)
    const siblings = [...document.body.children].filter((c) => c !== host && !c.hasAttribute('inert'))
    siblings.forEach((c) => {
      c.setAttribute('inert', '')
    })
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    if (panel.current) (panel.current.querySelector<HTMLElement>(FOCUSABLE) ?? panel.current).focus()
    return () => {
      siblings.forEach((c) => {
        c.removeAttribute('inert')
      })
      document.body.style.overflow = overflow
      host.remove()
      ;(opener?.isConnected ? opener : fallbackFocus()).focus()
    }
  }, [open, host, panel])
}

/** Keeps Tab and Shift+Tab inside `panel` (FND-004 V-2). */
export function trapTab(e: KeyboardEvent<HTMLElement>, panel: HTMLElement | null) {
  if (e.key !== 'Tab' || !panel) return
  const items = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)]
  if (items.length === 0) return
  const first = items[0]
  const last = items[items.length - 1]
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault()
    last.focus()
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault()
    first.focus()
  }
}
