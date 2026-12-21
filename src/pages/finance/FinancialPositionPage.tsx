import { useSearchParams } from 'react-router-dom'
import { Empty, ErrorState, Loading, QueryState } from '../../components/ui/queryPrimitives'
import { useFinancialPosition } from '../../hooks/api/usePnlReports'
import { reportParams } from '../../hooks/finance/financePeriod'
import { useRecapFilters } from '../../hooks/finance/useRecapFilters'
import { FinanceReportHeader } from './FinanceReportHeader'
import { FinancialPositionReport } from './FinancialPositionReport'
import { PnlReportTabs } from './PnlReportTabs'

export default function FinancialPositionPage() {
  const { filters, updateFilter, scopes, cutoff, ready } = useRecapFilters()
  const [search] = useSearchParams()
  const report = useFinancialPosition(filters.scope, filters.period, ready)
  const error = scopes.isError ? scopes : !filters.period && cutoff.isError ? cutoff : undefined
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Financial Position</h1>
      <FinanceReportHeader
        scope={filters.scope}
        scopes={scopes.data}
        period={filters.period}
        cutoff={report.data?.period.end}
        statuses={report.data?.statuses ?? []}
        onScopeChange={value => updateFilter('scope', value)}
        onPeriodChange={value => updateFilter('period', value)}
      />
      <PnlReportTabs section="financial-position" params={reportParams(search, filters.scope, filters.period)} />
      {error ? <ErrorState error={error.error} onRetry={error.refetch} /> : !ready ? <Loading /> :
        !filters.scope.startsWith('entity:') ? <Empty message="Choose an entity to view financial position." /> :
          <QueryState query={report}>{data => <FinancialPositionReport data={data} />}</QueryState>}
    </div>
  )
}
