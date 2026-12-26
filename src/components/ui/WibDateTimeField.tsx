import type { Ref } from 'react'
import { FormField } from './form'
import { Input } from './input'

export interface WibDateTimeFieldProps {
  id: string
  value: string
  onChange: (value: string) => void
  error?: string
  ref?: Ref<HTMLInputElement>
}

export function WibDateTimeField({ id, value, onChange, error, ref }: WibDateTimeFieldProps) {
  return (
    <FormField label="Date and time (WIB)" htmlFor={id} error={error}>
      <Input ref={ref} id={id} type="datetime-local" value={value} onChange={event => onChange(event.target.value)}
        aria-invalid={!!error} aria-describedby={error ? `${id}-error` : undefined} className="max-w-60 tabular-nums" />
    </FormField>
  )
}
