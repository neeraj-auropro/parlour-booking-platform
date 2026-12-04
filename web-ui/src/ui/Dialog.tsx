import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { BASE_CONTROL } from './Button'

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

export interface DialogProps {
  open: boolean
  title: string
  onClose: () => void
  children: ReactNode
  variant?: 'dialog' | 'sheet'
}

/** Where focus goes when the element that opened the dialog has gone (e.g. its row was removed). */
function fallbackFocus(): HTMLElement {
  const main = document.querySelector<HTMLElement>('main, [role="main"]')
  if (!main) return document.body
  if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1')
  return main
}

/**
 * Modal dialog (FND-004 V-2). While open: the rest of the page is `inert` (not reachable by
 * keyboard, pointer or screen-reader cursor) and does not scroll; focus starts inside, Tab /
 * Shift+Tab wrap inside; Escape, Close or a tap on the backdrop closes. On close focus returns to
 * the opener, or to the page's main region if the opener is gone. `variant="sheet"` = BottomSheet.
 */
export function Dialog({ open, title, onClose, children, variant = 'dialog' }: DialogProps) {
  const titleId = useId()
  const panel = useRef<HTMLDivElement>(null)
  // One detached host per dialog; the effect attaches it to <body> only while open.
  const [host] = useState(() => document.createElement('div'))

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
  }, [open, host])

  if (!open) return null

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.stopPropagation()
      onClose()
      return
    }
    if (e.key !== 'Tab' || !panel.current) return
    const items = [...panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)]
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

  const sheet = variant === 'sheet'
  return createPortal(
    <div
      data-testid="dialog-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      className={`fixed inset-0 z-50 flex bg-ink/40 ${sheet ? 'items-end' : 'items-center justify-center p-4'}`}
    >
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        className={`flex w-full flex-col gap-4 bg-surface p-5 text-ink shadow-card ${
          sheet ? 'rounded-t-sheet' : 'max-w-content rounded-card'
        }`}
      >
        <div className="flex items-center justify-between gap-3">
          <h2 id={titleId} className="font-heading text-title">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className={`${BASE_CONTROL} px-0 text-muted`}
          >
            <span aria-hidden="true">×</span>
          </button>
        </div>
        {children}
      </div>
    </div>,
    host,
  )
}

export function BottomSheet(props: Omit<DialogProps, 'variant'>) {
  return <Dialog {...props} variant="sheet" />
}
