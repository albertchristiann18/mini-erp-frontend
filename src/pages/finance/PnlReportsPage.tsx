import { Fragment } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Empty, ErrorState, Loading, QueryState } from '../../components/ui/queryPrimitives'
import { Table, TableBody, TableCell, TableRow } from '../../components/ui/table'
import { usePnlReport } from '../../hooks/api/usePnlReports'
import { useRecapFilters } from '../../hooks/finance/useRecapFilters'
import { reportParams } from '../../hooks/finance/financePeriod'
import { formatIDR } from '../../lib/utils'
import { FinanceReportHeader } from './FinanceReportHeader'
import { SalesExpensesReport } from './SalesExpensesReport'
import { PnlReportTabs } from './PnlReportTabs'

interface PnlReportsPageProps {
  section: 'income-statement' | 'sales-expenses'
}

export default function PnlReportsPage({ section }: PnlReportsPageProps) {
  const { filters, updateFilter, scopes, cutoff, ready } = useRecapFilters()
  const [search] = useSearchParams()
  const report = usePnlReport(section, filters.scope, filters.period, ready)
  const error = scopes.isError ? scopes : !filters.period && cutoff.isError ? cutoff : undefined
  const params = reportParams(search, filters.scope, filters.period)
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">{section === 'income-statement' ? 'Income Statement' : 'Sales & Expenses'}</h1>
      <FinanceReportHeader
        scope={filters.scope}
        scopes={scopes.data}
        period={filters.period}
        cutoff={report.data?.period.end}
        statuses={report.data?.statuses ?? []}
        onScopeChange={value => updateFilter('scope', value)}
        onPeriodChange={value => updateFilter('period', value)}
      />
      <PnlReportTabs section={section} params={params} />
      {error ? <ErrorState error={error.error} onRetry={error.refetch} /> : !ready ? <Loading /> : (
        <QueryState query={report}>{data => 'lines' in data ? data.lines.length === 0 ? <Empty message="No income statement data." /> : (
          <Table><TableBody>{data.lines.map(line => (
            <Fragment key={line.key}>
              <TableRow>
                <th scope="row" className="p-4 text-left">{line.label}</th>
                <TableCell className="text-right">{formatIDR(line.amount)}</TableCell>
              </TableRow>
              {!filters.scope.startsWith('entity:') && line.entities.map(item => (
                <TableRow key={item.entity}>
                  <th scope="row" className="pl-8 text-left font-normal">
                    {scopes.data?.entities.find(entity => entity.id === item.entity)?.name ?? item.entity}
                  </th>
                  <TableCell className="text-right">{formatIDR(item.amount)}</TableCell>
                </TableRow>
              ))}
            </Fragment>
          ))}</TableBody></Table>
        ) : <SalesExpensesReport data={data} params={params} scopes={scopes.data} />}</QueryState>
      )}
    </div>
  )
}
