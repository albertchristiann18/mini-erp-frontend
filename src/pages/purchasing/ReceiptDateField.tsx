import { useId } from 'react'
import { Input } from '../../components/ui/input'

interface Props {
  value: string
  onChange: (date: string) => void
}

export function ReceiptDateField({ value, onChange }: Props) {
  const errorId = useId()
  return (
    <div className="space-y-1">
      <label className="block space-y-1 text-xs text-muted-foreground">
        <span>Received Date</span>
        <Input type="date" value={value} onChange={event => onChange(event.target.value)} required className="max-w-44"
          aria-invalid={!value} aria-describedby={value ? undefined : errorId} />
      </label>
      {!value && <p id={errorId} className="text-xs text-destructive">Received Date is required.</p>}
    </div>
  )
}
