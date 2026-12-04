import type { ButtonHTMLAttributes, MouseEvent, ReactNode } from 'react'

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success'

const VARIANT: Record<ButtonVariant, string> = {
  primary: 'bg-primary text-primary-ink border-transparent',
  secondary: 'bg-surface text-ink border-line',
  ghost: 'bg-transparent text-primary border-transparent',
  danger: 'bg-danger-soft text-danger border-transparent',
  success: 'bg-success text-primary-ink border-transparent',
}

export const BASE_CONTROL =
  'min-h-tap min-w-tap inline-flex items-center justify-center gap-2 rounded-round border px-5 font-semibold ' +
  'transition-transform duration-[var(--motion)] motion-safe:active:scale-98 ' +
  'disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:cursor-not-allowed aria-disabled:opacity-50'

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  loading?: boolean
  block?: boolean
  children: ReactNode
}

/**
 * Prototype `.btn` (#ui-kit). While loading the button stays focusable (aria-disabled, not
 * disabled) so keyboard focus is not lost, but clicks are ignored and it is announced as busy.
 */
export function Button({
  variant = 'primary',
  loading = false,
  block = false,
  type = 'button',
  className = '',
  onClick,
  children,
  ...rest
}: ButtonProps) {
  const handleClick = (e: MouseEvent<HTMLButtonElement>) => {
    if (loading) {
      e.preventDefault()
      return
    }
    onClick?.(e)
  }
  return (
    <button
      type={type}
      aria-disabled={loading || undefined}
      aria-busy={loading || undefined}
      className={`${BASE_CONTROL} ${VARIANT[variant]} ${block ? 'w-full' : ''} ${className}`.trim()}
      onClick={handleClick}
      {...rest}
    >
      {loading && (
        <span
          aria-hidden="true"
          className="size-4 rounded-round border-2 border-current border-t-transparent motion-safe:animate-spin"
        />
      )}
      {children}
    </button>
  )
}
