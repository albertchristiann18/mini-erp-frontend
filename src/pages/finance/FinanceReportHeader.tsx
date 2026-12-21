import { useState } from 'react'
import { Badge } from '../../components/ui/badge'
import { Button } from '../../components/ui/button'
import { Input } from '../../components/ui/input'
import { useAuth } from '../../contexts/AuthContext'
import type { FinanceScope, FinanceScopeOptions, RecapPeriodStatus } from '../../types/finance'
import { FinancePeriodCloseDialog } from './FinancePeriodCloseDialog'
import { FinancePeriodReopenDialog } from './FinancePeriodReopenDialog'

interface FinanceReportHeaderProps {
  scope: FinanceScope
  scopes: FinanceScopeOptions | undefined
  period: string
  cutoff?: string
  statuses: RecapPeriodStatus[]
  onScopeChange: (scope: string) => void
  onPeriodChange: (period: string) => void
}

export function FinanceReportHeader({
  scope, scopes, period, cutoff, statuses, onScopeChange, onPeriodChange,
}: FinanceReportHeaderProps) {
  const { user } = useAuth()
  const [dialog, setDialog] = useState<{ context: string; action: 'close' | 'reopen' }>()
  const context = `${scope}:${period}`
  const status = statuses.find(item => scope === `entity:${item.entity}`)?.status
  const canClose = (user?.role === 'admin' || user?.role === 'finance') && (status === 'OPEN' || status === 'STALE')
  const canReopen = user?.role === 'admin' && status === 'CLOSED'
  return (
    <section aria-label="Report filters" className="sticky -top-6 z-10 flex flex-wrap items-end gap-3 border-b bg-background py-3">
      <label className="grid gap-1 text-sm font-medium">
        Scope
        <select
          value={scope}
          onChange={event => { setDialog(undefined); onScopeChange(event.target.value) }}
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
        <Input type="month" value={period} onChange={event => { setDialog(undefined); onPeriodChange(event.target.value) }} />
      </label>
      <div aria-label="Period status" className="flex flex-wrap gap-2">
        {statuses.map(({ entity, status }) => (
          <Badge key={entity} variant={status === 'CLOSED' ? 'secondary' : 'outline'}>
            {scopes?.entities.find(option => option.id === entity)?.name ?? 'Entity'} · {status === 'OPEN' ? 'Open' : status === 'STALE' ? 'Stale' : 'Closed'}
          </Badge>
        ))}
      </div>
      {canClose && <Button onClick={() => setDialog({ context, action: 'close' })}>Close</Button>}
      {canReopen && <Button onClick={() => setDialog({ context, action: 'reopen' })}>Reopen</Button>}
      {dialog?.context === context && dialog.action === 'close' && <FinancePeriodCloseDialog key={context} scope={scope} period={period} cutoff={cutoff} onClose={() => setDialog(current => current === dialog ? undefined : current)} />}
      {dialog?.context === context && dialog.action === 'reopen' && <FinancePeriodReopenDialog key={context} entity={scope.slice(7)} period={period} onClose={() => setDialog(current => current === dialog ? undefined : current)} />}
    </section>
  )
}
