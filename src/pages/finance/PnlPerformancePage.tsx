import { useSearchParams } from 'react-router-dom'
import { Input } from '../../components/ui/input'
import { Empty, ErrorState, Loading, QueryState } from '../../components/ui/queryPrimitives'
import { usePnlPerformance } from '../../hooks/api/usePnlReports'
import { reportParams } from '../../hooks/finance/financePeriod'
import { useRecapFilters } from '../../hooks/finance/useRecapFilters'
import { FinanceScopeSelect } from './FinanceScopeSelect'
import { OpeningsPrompt } from './OpeningsPrompt'
import { PnlPerformanceTable } from './PnlPerformanceTable'
import { PnlReportTabs } from './PnlReportTabs'

export default function PnlPerformancePage() {
  const { filters, updateFilter, updateRange, from, to, needsRangeDefaults, scopes, cutoff } = useRecapFilters()
  const [search] = useSearchParams()
  const month = /^\d{4}-(0[1-9]|1[0-2])$/
  const valid = !!from && !!to && month.test(from) && month.test(to) && from >= '0001-03' && to >= from
    && (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + Number(to.slice(5)) - Number(from.slice(5)) < 120
  const report = usePnlPerformance(filters.scope, from ?? '', to ?? '', valid && !!scopes.data)
  const error = scopes.isError ? scopes : needsRangeDefaults && cutoff.isError ? cutoff : undefined
  const entity = filters.scope.startsWith('entity:') ? filters.scope.slice(7) : ''
  return <div className="space-y-4">
    <h1 className="text-2xl font-semibold">P&L Performance</h1>
    <section aria-label="Report filters" className="sticky -top-6 z-10 flex flex-wrap items-end gap-3 border-b bg-background py-3">
      <FinanceScopeSelect scope={filters.scope} scopes={scopes.data} onChange={value => updateFilter('scope', value)} />
      <label className="grid gap-1 text-sm font-medium">From<Input type="month" min="0001-03" value={from ?? ''} onChange={event => updateRange('from', event.target.value)} /></label>
      <label className="grid gap-1 text-sm font-medium">To<Input type="month" min="0001-03" value={to ?? ''} onChange={event => updateRange('to', event.target.value)} /></label>
    </section>
    <PnlReportTabs section="pnl-performance" params={reportParams(search, filters.scope, filters.period)} />
    {error ? <ErrorState error={error.error} onRetry={error.refetch} /> : needsRangeDefaults || !scopes.data ? <Loading /> : !valid ?
      <p role="alert">Choose a range from March 0001 of at most 120 months, with From no later than To.</p> :
      report.error?.status === 409 ? <OpeningsPrompt entity={entity} /> :
      <QueryState query={report}>{data => data.months.length === 0 ? <Empty message="No performance data." /> : <div className="space-y-6">
        <PnlPerformanceTable key={`months:${filters.scope}:${from}:${to}`} rows={data.months} scope={filters.scope} scopes={scopes.data} />
        <PnlPerformanceTable key={`ratios:${filters.scope}:${from}:${to}`} rows={data.ratios} scope={filters.scope} scopes={scopes.data} ratios />
      </div>}</QueryState>}
  </div>
}
