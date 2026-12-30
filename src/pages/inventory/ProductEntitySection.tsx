import { Link } from 'react-router-dom'
import { ErrorState, Loading } from '../../components/ui/queryPrimitives'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../components/ui/select'
import { useAuth } from '../../contexts/AuthContext'
import { useUpdateProduct } from '../../hooks/api/inventory'
import { useFinanceScopeOptions } from '../../hooks/api/useRecap'
import { entityOptions } from '../../lib/entityOptions'
import { serverMessage, type ApiError } from '../../lib/errors'
import { toast } from '../../lib/toast'

// Radix Select items cannot have an empty value.
const NONE = 'none'

interface ProductEntitySectionProps {
  productId: string
  entityId: string | null
  /** A mirror's entity cannot change. */
  locked: boolean
}

export function ProductEntitySection({ productId, entityId, locked }: ProductEntitySectionProps) {
  const { user } = useAuth()
  const isStaff = user?.is_staff
  const scopes = useFinanceScopeOptions()
  const update = useUpdateProduct()
  const entities = scopes.data?.entities

  const save = (value: string) => {
    // Inside a <form>, Radix can emit '' while the options are syncing.
    if (!value) return
    update.mutate(
      { id: productId, data: { business_entity: value === NONE ? null : value } },
      {
        onSuccess: () => toast.success('Business entity saved'),
        onError: err => toast.error(serverMessage(err as unknown as ApiError)),
      },
    )
  }

  const renderValue = () => {
    if (!entities) {
      if (!scopes.isError) return <Loading className="py-0" />
      return (
        <div className="flex items-center gap-2 text-sm text-destructive">
          <ErrorState compact error={scopes.error} onRetry={scopes.refetch} />
          Could not load business entities
        </div>
      )
    }
    // An admin who is not staff cannot pick here, but can set up the first entity.
    const canSetUp = user?.role === 'admin'
    if (entities.length === 0 && !locked && (isStaff || canSetUp)) {
      const setUp = 'Set up a business entity first'
      return (
        <p className="text-sm text-muted-foreground">
          No business entities yet. {canSetUp ? <Link to="/inventory/business-entities" className="text-primary underline">{setUp}</Link> : setUp}.
        </p>
      )
    }
    if (locked || !isStaff) return <p className="text-sm">{entityId ? entities.find(e => e.id === entityId)?.name ?? entityId : 'No entity'}</p>
    return (
      <Select value={entityId ?? NONE} onValueChange={save} disabled={update.isPending}>
        <SelectTrigger aria-label="Business entity" className="max-w-sm">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>No entity</SelectItem>
          {entityOptions(entities, entityId).map(e => <SelectItem key={e.id} value={e.id}>{e.label}</SelectItem>)}
        </SelectContent>
      </Select>
    )
  }

  return (
    <div className="rounded-lg border bg-card p-6 space-y-3">
      <h2 className="text-lg font-semibold">Business entity</h2>
      {renderValue()}
    </div>
  )
}
