import { Input } from '../../components/ui/input'
import type { FinanceCashAccount, FinanceScopeOptions, FinanceSubcategory, RecapFilters } from '../../types/finance'
import { EntityFilter } from './EntityFilter'
import { categoryOptions, directionOptions } from './recapOptions'

interface RecapFilterBarProps {
  filters: RecapFilters
  accounts: FinanceCashAccount[]
  scopes: FinanceScopeOptions
  subcategories: FinanceSubcategory[]
  onChange: (key: keyof RecapFilters, value: string) => void
}

export function RecapFilterBar({ filters, accounts, scopes, subcategories, onChange }: RecapFilterBarProps) {
  const selects = [
    { key: 'account', label: 'Account', options: accounts },
    { key: 'category', label: 'Category', options: categoryOptions },
    {
      key: 'subcategory',
      label: 'Subcategory',
      options: subcategories.filter(subcategory => !filters.category || subcategory.category === filters.category),
    },
    { key: 'direction', label: 'Direction', options: directionOptions },
  ] as const

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6" aria-label="Transaction filters">
      <EntityFilter scope={filters.scope} scopes={scopes} value={filters.entity ?? ''} onChange={value => onChange('entity', value)} />
      <label className="grid gap-1 text-sm">
        From date
        <Input type="date" value={filters.date_from ?? ''} max={filters.date_to} onChange={event => onChange('date_from', event.target.value)} />
      </label>
      <label className="grid gap-1 text-sm">
        To date
        <Input type="date" value={filters.date_to ?? ''} min={filters.date_from} onChange={event => onChange('date_to', event.target.value)} />
      </label>
      {selects.map(({ key, label, options }) => (
        <label key={key} className="grid gap-1 text-sm">
          {label}
          <select
            className="h-9 rounded-md border bg-background px-2"
            value={filters[key] ?? ''}
            onChange={event => onChange(key, event.target.value)}
          >
            <option value="">All</option>
            {options.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
          </select>
        </label>
      ))}
    </div>
  )
}
