import type { ButtonHTMLAttributes } from 'react'

export interface SwitchProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onChange' | 'role'> {
  checked: boolean
  /** Accessible name, e.g. "Eyebrow threading shown". */
  label: string
  onChange: (checked: boolean) => void
}

/** Prototype `.switch` (SET-004): an on/off button with role="switch"; 44 px touch target, token colours. */
export function Switch({ checked, label, onChange, className = '', ...rest }: SwitchProps) {
  return (
    <button
      {...rest}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => {
        onChange(!checked)
      }}
      className={`inline-flex min-h-tap min-w-tap shrink-0 items-center justify-center rounded-round ${className}`.trim()}
    >
      <span
        aria-hidden="true"
        className={`flex w-tap items-center rounded-round p-1 transition-colors duration-[var(--motion)] ${
          checked ? 'justify-end bg-success' : 'justify-start border border-muted bg-line'
        }`}
      >
        {/* Knob: page colour on green when on, text colour on grey when off — visible in both themes. */}
        <span className={`h-5 w-5 rounded-round shadow-card ${checked ? 'bg-surface' : 'bg-muted'}`} />
      </span>
    </button>
  )
}
