import { Input } from '../../../components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../components/ui/select'
import type { StockCostInput } from '../../../hooks/inventory/stockHelpers'

interface Props {
  delta: number
  value: StockCostInput
  latestCost?: string | null
  onChange: (input: StockCostInput) => void
}

export function StockCostFields({ delta, value, latestCost, onChange }: Props) {
  if (delta > 0) {
    return (
      <Input aria-label="Unit Cost (IDR)" placeholder="Unit Cost (IDR)" type="number" min={0} step="0.01"
        value={value.unit_cost ?? latestCost ?? ''} onChange={event => onChange({ ...value, unit_cost: event.target.value })} />
    )
  }
  if (delta < 0) {
    return (
      <div className="grid gap-1">
        <Select value={value.reason ?? ''} onValueChange={reason => onChange({ ...value, reason: reason === 'endorse' ? 'endorse' : 'adjustment' })}>
          <SelectTrigger aria-label="Reason"><SelectValue placeholder="Choose reason" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="adjustment">Adjustment</SelectItem>
            <SelectItem value="endorse">Endorse</SelectItem>
          </SelectContent>
        </Select>
        <Input aria-label="Notes" placeholder="Notes (optional)" maxLength={2000} value={value.note ?? ''}
          onChange={event => onChange({ ...value, note: event.target.value })} />
      </div>
    )
  }
  return null
}
