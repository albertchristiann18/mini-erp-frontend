import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../components/ui/select'
import { ErrorState } from '../../../components/ui/queryPrimitives'
import { useFinanceScopeOptions } from '../../../hooks/api/useRecap'
import { entityOptions } from '../../../lib/entityOptions'

interface Props {
  value: string
  editable: boolean
  onChange: (value: string) => void
}

export function BuyingEntityField({ value, editable, onChange }: Props) {
  const scopes = useFinanceScopeOptions()
  const entities = scopes.data?.entities ?? []
  const name = entities.find(entity => entity.id === value)?.name
  const options = entityOptions(entities, value)

  return (
    <div>
      <p className="text-xs text-muted-foreground mb-1">Buying Entity</p>
      {scopes.isError && (editable || value) ? <ErrorState error={scopes.error} onRetry={scopes.refetch} compact />
        : scopes.isLoading && (editable || value) ? <p role="status" className="text-sm">Loading buying entities…</p>
        : editable && options.length > 0 ? (
          <Select value={value || 'none'} onValueChange={id => onChange(id === 'none' ? '' : id)}>
            <SelectTrigger aria-label="Buying Entity" className="h-7 text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="none">No buying entity</SelectItem>
              {options.map(entity => <SelectItem key={entity.id} value={entity.id}>{entity.label}</SelectItem>)}
            </SelectContent>
          </Select>
        ) : <p className="text-sm font-semibold">{name ?? (value || (editable ? 'No buying entities available' : 'No buying entity'))}</p>}
    </div>
  )
}
