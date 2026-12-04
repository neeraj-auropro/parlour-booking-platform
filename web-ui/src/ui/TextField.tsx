import { useId, type InputHTMLAttributes, type ReactNode } from 'react'

export const FIELD_CONTROL =
  'min-h-tap w-full rounded-control border bg-surface px-3 text-ink disabled:cursor-not-allowed disabled:opacity-50'

export function FieldMessages({ id, hint, error }: { id: string; hint?: ReactNode; error?: ReactNode }) {
  if (!error && !hint) return null
  return (
    <span id={id} className={`text-small ${error ? 'text-danger' : 'text-muted'}`}>
      {error || hint}
    </span>
  )
}

export interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> {
  label: string
  hint?: ReactNode
  error?: ReactNode
}

/** Prototype `.field`: visible label, hint or error linked by aria-describedby. */
export function TextField({ label, hint, error, className = '', ...rest }: TextFieldProps) {
  const id = useId()
  const msgId = `${id}-msg`
  const hasMsg = Boolean(error || hint) // an empty error must not hide the hint
  return (
    <div className={`flex flex-col gap-1 ${className}`.trim()}>
      <label htmlFor={id} className="text-small font-semibold">
        {label}
      </label>
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={hasMsg ? msgId : undefined}
        className={`${FIELD_CONTROL} ${error ? 'border-danger' : 'border-line'}`}
        {...rest}
      />
      <FieldMessages id={msgId} hint={hint} error={error} />
    </div>
  )
}
