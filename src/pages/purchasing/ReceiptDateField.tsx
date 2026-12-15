import { Input } from '../../components/ui/input'

interface Props {
  value: string
  onChange: (date: string) => void
}

export function ReceiptDateField({ value, onChange }: Props) {
  return (
    <label className="block space-y-1 text-xs text-muted-foreground">
      <span>Received Date</span>
      <Input type="date" value={value} onChange={event => onChange(event.target.value)} required className="max-w-44" />
    </label>
  )
}
