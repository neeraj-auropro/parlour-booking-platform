import { useEffect, type ReactNode } from 'react'
import { Button } from './Button'

export interface ToastProps {
  open: boolean
  message: string
  onDismiss: () => void
  duration?: number
}

/** Polite live-region message that dismisses itself (prototype `.toast`). */
export function Toast({ open, message, onDismiss, duration = 3000 }: ToastProps) {
  useEffect(() => {
    if (!open) return
    const t = setTimeout(onDismiss, duration)
    return () => {
      clearTimeout(t)
    }
  }, [open, duration, onDismiss])
  if (!open) return null
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-4 bottom-above-tabbar z-50 rounded-card bg-ink px-4 py-3 text-bg shadow-card motion-safe:animate-pulse"
    >
      {message}
    </div>
  )
}

/** Loading placeholder: blocks are hidden from screen readers; the container says what loads. */
export function Skeleton({ lines = 3, label = 'Loading' }: { lines?: number; label?: string }) {
  return (
    <div aria-busy="true" aria-label={label} role="status" className="flex flex-col gap-2">
      {Array.from({ length: lines }, (_, i) => (
        <div
          key={i}
          aria-hidden="true"
          className="h-skeleton rounded-control bg-surface-2 motion-safe:animate-pulse"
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
  title = "Couldn't load.",
  message,
  onRetry,
}: {
  title?: string
  message: string
  onRetry: () => void
}) {
  return (
    <div role="alert" className="flex flex-col gap-2 rounded-card bg-danger-soft p-4 text-danger">
      <p>
        <strong>{title}</strong> {message}
      </p>
      <div>
        <Button variant="secondary" onClick={onRetry}>
          Try again
        </Button>
      </div>
    </div>
  )
}
