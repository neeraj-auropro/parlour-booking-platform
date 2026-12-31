import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useI18n } from '../i18n/useI18n'
import { BASE_CONTROL } from './Button'
import { trapTab, useModal } from './modal'

export interface DialogProps {
  open: boolean
  title: string
  onClose: () => void
  children: ReactNode
  variant?: 'dialog' | 'sheet'
}

/**
 * Modal dialog (FND-004 V-2). While open: the rest of the page is `inert` (not reachable by
 * keyboard, pointer or screen-reader cursor) and does not scroll; focus starts inside, Tab /
 * Shift+Tab wrap inside; Escape, Close or a tap on the backdrop closes. On close focus returns to
 * the opener, or to the page's main region if the opener is gone. `variant="sheet"` = BottomSheet.
 */
export function Dialog({ open, title, onClose, children, variant = 'dialog' }: DialogProps) {
  const { t } = useI18n()
  const titleId = useId()
  const panel = useRef<HTMLDivElement>(null)
  // One detached host per dialog; the effect attaches it to <body> only while open.
  const [host] = useState(() => document.createElement('div'))

  useModal(open, host, panel)

  if (!open) return null

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.stopPropagation()
      onClose()
      return
    }
    trapTab(e, panel.current)
  }

  const sheet = variant === 'sheet'
  return createPortal(
    <div
      data-testid="dialog-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      className={`fixed inset-0 z-50 flex justify-center bg-ink/40 ${sheet ? 'items-end' : 'items-center p-4'}`}
    >
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        // The page behind doesn't scroll while a dialog is open, so a panel taller than the screen (long time
        // grids, a short phone) scrolls itself and its last item and buttons stay reachable; the scroll never
        // reaches the page. A sheet keeps the content width on a wide screen (an iPad), like the page above it.
        className={`flex max-h-dialog w-full max-w-content flex-col gap-4 overflow-y-auto overscroll-contain bg-surface p-5 text-ink shadow-card ${
          sheet ? 'rounded-t-sheet' : 'rounded-card'
        }`}
      >
        <div className="flex items-center justify-between gap-3">
          <h2 id={titleId} className="font-heading text-title">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.closeLabel')}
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
