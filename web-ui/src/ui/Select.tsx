import { useId, type ReactNode, type SelectHTMLAttributes } from 'react'
import { FIELD_CONTROL, FieldMessages } from './TextField'

export interface SelectOption {
  value: string
  label: string
}

export interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'id'> {
  label: string
  options: SelectOption[]
  hint?: ReactNode
  error?: ReactNode
}

/** Native select (best keyboard and screen-reader support on phones), styled like a field. */
export function Select({ label, options, hint, error, className = '', ...rest }: SelectProps) {
  const id = useId()
  const msgId = `${id}-msg`
  const hasMsg = Boolean(error || hint) // an empty error must not hide the hint
  return (
    <div className={`flex flex-col gap-1 ${className}`.trim()}>
      <label htmlFor={id} className="text-small font-semibold">
        {label}
      </label>
      <select
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={hasMsg ? msgId : undefined}
        className={`${FIELD_CONTROL} ${error ? 'border-danger' : 'border-line'}`}
        {...rest}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <FieldMessages id={msgId} hint={hint} error={error} />
    </div>
  )
}
