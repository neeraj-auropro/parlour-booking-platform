import { useEffect, useRef, type ReactNode } from 'react'
import { useI18n } from '../i18n/useI18n'
import { Button } from './Button'

export interface ToastProps {
  open: boolean
  message: string
  onDismiss: () => void
  duration?: number
}

/**
 * Prototype `.toast`. The live region stays mounted and only its text changes, so screen readers
 * announce it reliably. The timer starts when the toast opens and is not reset by re-renders
 * (the latest onDismiss is kept in a ref).
 */
export function Toast({ open, message, onDismiss, duration = 3000 }: ToastProps) {
  const dismiss = useRef(onDismiss)
  useEffect(() => {
    dismiss.current = onDismiss
  }, [onDismiss])
  useEffect(() => {
    if (!open) return
    const t = setTimeout(() => {
      dismiss.current()
    }, duration)
    return () => {
      clearTimeout(t)
    }
  }, [open, duration])
  return (
    <div role="status" className="fixed inset-x-4 bottom-above-tabbar z-50">
      {open && <div className="rounded-card bg-ink px-4 py-3 text-bg shadow-card">{message}</div>}
    </div>
  )
}

/** Prototype `.skeleton`: shimmer blocks hidden from screen readers; the container says what loads. */
export function Skeleton({ lines = 3, label }: { lines?: number; label?: string }) {
  const { t } = useI18n()
  return (
    <div
      aria-busy="true"
      aria-label={label ?? t('common.loading')}
      role="status"
      className="flex flex-col gap-2"
    >
      {Array.from({ length: lines }, (_, i) => (
        <div
          key={i}
          aria-hidden="true"
          className="h-skeleton rounded-control shimmer motion-safe:animate-shimmer"
        />
      ))}
    </div>
  )
}

export function EmptyState({ title, text, action }: { title: string; text: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-3 py-6 text-center text-muted">
      <h2 className="font-heading text-title text-ink">{title}</h2>
      <p>{text}</p>
      {action}
    </div>
  )
}

export function ErrorState({
  title,
  message,
  onRetry,
}: {
  title?: string
  message: string
  onRetry: () => void
}) {
  const { t } = useI18n()
  return (
    <div role="alert" className="flex flex-col gap-2 rounded-card bg-danger-soft p-4 text-danger">
      <p>
        <strong>{title ?? t('error.loadFailed')}</strong> {message}
      </p>
      <div>
        <Button variant="secondary" onClick={onRetry}>
          {t('common.retry')}
        </Button>
      </div>
    </div>
  )
}
