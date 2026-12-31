import { Badge, type BadgeProps } from '../../components/ui/badge'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../../components/ui/dialog'
import { Empty, QueryState } from '../../components/ui/queryPrimitives'
import { useFinancePeriodHistory } from '../../hooks/api/useFinancePeriodClose'
import { jakartaDateTime } from '../../hooks/finance/financePeriod'
import type { FinancePeriodAction, FinanceScope } from '../../types/finance'

const actions: Record<FinancePeriodAction, { label: string; variant: BadgeProps['variant'] }> = {
  CLOSED: { label: 'Closed', variant: 'secondary' },
  REOPENED: { label: 'Reopened', variant: 'outline' },
  MARKED_OUTDATED: { label: 'Marked outdated', variant: 'warning' },
}

interface FinancePeriodHistoryDialogProps {
  scope: FinanceScope
  period: string
  onClose: () => void
}

export function FinancePeriodHistoryDialog({ scope, period, onClose }: FinancePeriodHistoryDialogProps) {
  const query = useFinancePeriodHistory(scope, period)
  return (
    <Dialog open onOpenChange={open => { if (!open) onClose() }}>
      <DialogContent aria-describedby={undefined}>
        <DialogHeader><DialogTitle>Period history</DialogTitle></DialogHeader>
        <QueryState query={query}>
          {({ history }) => history.length === 0 ? <Empty message="No history yet" /> : (
            // Focusable so the keyboard can scroll a long history.
            <ol aria-label="History" tabIndex={0} className="divide-y text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary">
              {history.map(item => (
                <li key={item.id} className="space-y-1 py-3 [overflow-wrap:anywhere]">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={actions[item.action].variant}>{actions[item.action].label}</Badge>
                    <span className="font-medium">{item.user_name ?? 'Unknown user'}</span>
                    <time dateTime={item.created_at} className="text-muted-foreground tabular-nums">{jakartaDateTime(item.created_at)} WIB</time>
                  </div>
                  {item.reason && <p className="whitespace-pre-wrap">{item.reason}</p>}
                  {item.caused_by_period && <p className="text-muted-foreground">Caused by reopening {item.caused_by_period}</p>}
                  {item.outdated_periods.length > 0 && <p className="text-muted-foreground">Made outdated: {item.outdated_periods.join(', ')}</p>}
                </li>
              ))}
            </ol>
          )}
        </QueryState>
      </DialogContent>
    </Dialog>
  )
}
