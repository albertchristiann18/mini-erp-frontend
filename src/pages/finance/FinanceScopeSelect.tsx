import type { FinanceScope, FinanceScopeOptions } from '../../types/finance'

export function FinanceScopeSelect({ scope, scopes, onChange }: { scope: FinanceScope; scopes: FinanceScopeOptions | undefined; onChange: (value: string) => void }) {
  const known = scopes && (scopes.brands.some(brand => scope === `brand:${brand.id}`) || scopes.entities.some(entity => scope === `entity:${entity.id}`))
  return <label className="grid gap-1 text-sm font-medium">
    Scope
    <select value={scope} onChange={event => onChange(event.target.value)} className="h-9 rounded-md border bg-background px-2">
      <option value="company">Company</option>
      {scope !== 'company' && !known && <option value={scope}>Selected scope</option>}
      <optgroup label="Brands">{scopes?.brands.map(brand => <option key={brand.id} value={`brand:${brand.id}`}>{brand.name}</option>)}</optgroup>
      <optgroup label="Business entities">{scopes?.entities.map(entity => <option key={entity.id} value={`entity:${entity.id}`}>{entity.name}</option>)}</optgroup>
    </select>
  </label>
}
