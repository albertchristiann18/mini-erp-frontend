import { useState } from 'react'
import { Badge } from '../../components/ui/badge'
import { Button } from '../../components/ui/button'
import { Input } from '../../components/ui/input'
import { useAuth } from '../../contexts/AuthContext'
import { jakartaDay } from '../../hooks/finance/financePeriod'
import type { FinanceScope, FinanceScopeOptions, RecapPeriodStatus } from '../../types/finance'
import { FinancePeriodCloseDialog } from './FinancePeriodCloseDialog'
import { FinancePeriodHistoryDialog } from './FinancePeriodHistoryDialog'
import { FinancePeriodReopenDialog } from './FinancePeriodReopenDialog'
import { FinanceScopeSelect } from './FinanceScopeSelect'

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
  const [dialog, setDialog] = useState<{ context: string; action: 'close' | 'reopen' | 'history' }>()
  const context = `${scope}:${period}`
  const openAction = dialog?.context === context ? dialog.action : undefined
  // Only closes the dialog this render opened, so a late call cannot close a newer one.
  const closeDialog = () => setDialog(current => current === dialog ? undefined : current)
  const status = statuses.find(item => scope === `entity:${item.entity}`)?.status
  const canClose = (user?.role === 'admin' || user?.role === 'finance') && (status === 'OPEN' || status === 'STALE')
  const canReopen = user?.role === 'admin' && status === 'CLOSED'
  const badge = ({ entity, status, closed_at }: RecapPeriodStatus) => <Badge key={entity} variant={status === 'CLOSED' ? 'secondary' : 'outline'}>
    {scopes?.entities.find(option => option.id === entity)?.name ?? 'Entity'} · {status === 'OPEN' ? 'Open' : status === 'STALE' ? 'Stale' : 'Closed'}{closed_at && <> · <time dateTime={closed_at}>{jakartaDay(closed_at)}</time></>}
  </Badge>
  return (
    <section aria-label="Report filters" className="sticky -top-6 z-10 flex flex-wrap items-end gap-3 border-b bg-background py-3">
      <FinanceScopeSelect scope={scope} scopes={scopes} onChange={value => { setDialog(undefined); onScopeChange(value) }} />
      <label className="grid gap-1 text-sm font-medium">
        Period
        <Input type="month" value={period} onChange={event => { setDialog(undefined); onPeriodChange(event.target.value) }} />
      </label>
      <div aria-label="Period status" className="flex flex-wrap gap-2">
        {scope === 'company' && scopes ? <>
          {scopes.brands.map(brand => {
            const members = statuses.filter(item => scopes.entities.some(entity => entity.id === item.entity && entity.brand_id === brand.id))
            return members.length > 0 && <div key={brand.id} role="group" aria-label={brand.name} className="flex flex-wrap items-center gap-2"><span>{brand.name}</span>{members.map(badge)}</div>
          })}
          {statuses.filter(item => !scopes.entities.some(entity => entity.id === item.entity && scopes.brands.some(brand => brand.id === entity.brand_id))).map(badge)}
        </> : statuses.map(badge)}
      </div>
      {canClose && <Button onClick={() => setDialog({ context, action: 'close' })}>Close</Button>}
      {canReopen && <Button onClick={() => setDialog({ context, action: 'reopen' })}>Reopen</Button>}
      {scope.startsWith('entity:') && period && <Button variant="outline" onClick={() => setDialog({ context, action: 'history' })}>History</Button>}
      {openAction === 'close' && <FinancePeriodCloseDialog key={context} scope={scope} period={period} cutoff={cutoff} onClose={closeDialog} />}
      {openAction === 'reopen' && <FinancePeriodReopenDialog key={context} entity={scope.slice(7)} period={period} onClose={closeDialog} />}
      {openAction === 'history' && <FinancePeriodHistoryDialog key={context} scope={scope} period={period} onClose={closeDialog} />}
    </section>
  )
}
