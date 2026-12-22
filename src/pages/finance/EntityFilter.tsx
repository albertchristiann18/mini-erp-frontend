import type { FinanceScope, FinanceScopeOptions } from '../../types/finance'

interface EntityFilterProps {
  scope: FinanceScope
  scopes: FinanceScopeOptions | undefined
  value: string
  onChange: (value: string) => void
}

export function EntityFilter({ scope, scopes, value, onChange }: EntityFilterProps) {
  if (scope.startsWith('entity:')) return null
  const entities = scopes?.entities.filter(entity => scope === 'company' || scope === `brand:${entity.brand_id}`) ?? []
  return <label className="grid gap-1 text-sm">Entity<select className="h-9 rounded-md border bg-background px-2" value={value} onChange={event => onChange(event.target.value)}>
    <option value="">All</option>
    {entities.map(entity => <option key={entity.id} value={entity.id}>{entity.name}</option>)}
  </select></label>
}
