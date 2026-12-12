import { Badge } from '../../components/ui/badge'
import { Input } from '../../components/ui/input'
import type { FinanceScope, FinanceScopeOptions, RecapPeriodStatus } from '../../types/finance'

interface FinanceReportHeaderProps {
  scope: FinanceScope
  scopes: FinanceScopeOptions | undefined
  period: string
  statuses: RecapPeriodStatus[]
  onScopeChange: (scope: string) => void
  onPeriodChange: (period: string) => void
}

export function FinanceReportHeader({
  scope, scopes, period, statuses, onScopeChange, onPeriodChange,
}: FinanceReportHeaderProps) {
  return (
    <section aria-label="Report filters" className="sticky -top-6 z-10 flex flex-wrap items-end gap-3 border-b bg-background py-3">
      <label className="grid gap-1 text-sm font-medium">
        Scope
        <select
          value={scope}
          onChange={event => onScopeChange(event.target.value)}
          className="h-9 rounded-md border bg-background px-2"
        >
          <option value="company">Company</option>
          {scope !== 'company' && !scopes && <option value={scope}>Selected scope</option>}
          <optgroup label="Brands">
            {scopes?.brands.map(brand => (
              <option key={brand.id} value={`brand:${brand.id}`}>{brand.name}</option>
            ))}
          </optgroup>
          <optgroup label="Business entities">
            {scopes?.entities.map(entity => (
              <option key={entity.id} value={`entity:${entity.id}`}>{entity.name}</option>
            ))}
          </optgroup>
        </select>
      </label>
      <label className="grid gap-1 text-sm font-medium">
        Period
        <Input type="month" value={period} onChange={event => onPeriodChange(event.target.value)} />
      </label>
      <div aria-label="Period status" className="flex flex-wrap gap-2">
        {statuses.map(({ entity, status }) => (
          <Badge key={entity} variant={status === 'CLOSED' ? 'secondary' : 'outline'}>
            {scopes?.entities.find(option => option.id === entity)?.name ?? 'Entity'} · {status === 'OPEN' ? 'Open' : 'Closed'}
          </Badge>
        ))}
      </div>
    </section>
  )
}
