import { Fragment } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Empty, ErrorState, Loading, QueryState } from '../../components/ui/queryPrimitives'
import { Table, TableBody, TableCell, TableRow } from '../../components/ui/table'
import { usePnlReport } from '../../hooks/api/usePnlReports'
import { useRecapFilters } from '../../hooks/finance/useRecapFilters'
import { formatIDR } from '../../lib/utils'
import { FinanceReportHeader } from './FinanceReportHeader'
import { SalesExpensesReport } from './SalesExpensesReport'

interface PnlReportsPageProps {
  section: 'income-statement' | 'sales-expenses'
}

export default function PnlReportsPage({ section }: PnlReportsPageProps) {
  const { filters, updateFilter, scopes, cutoff, ready } = useRecapFilters()
  const [search] = useSearchParams()
  const report = usePnlReport(section, filters.scope, filters.period, ready)
  const error = scopes.isError ? scopes : !filters.period && cutoff.isError ? cutoff : undefined
  const params = new URLSearchParams()
  for (const key of ['scope', 'period', 'from', 'to']) {
    const value = key === 'scope' ? filters.scope : key === 'period' ? filters.period : search.get(key)
    if (value) params.set(key, value)
  }
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">{section === 'income-statement' ? 'Income Statement' : 'Sales & Expenses'}</h1>
      <FinanceReportHeader
        scope={filters.scope}
        scopes={scopes.data}
        period={filters.period}
        statuses={report.data?.statuses ?? []}
        onScopeChange={value => updateFilter('scope', value)}
        onPeriodChange={value => updateFilter('period', value)}
      />
      <nav aria-label="Reports" className="flex gap-4">
        <Link className="border-b-2 border-transparent py-2 aria-[current=page]:border-primary aria-[current=page]:font-semibold hover:underline"
          to={`/finance/reports/income-statement?${params}`} aria-current={section === 'income-statement' ? 'page' : undefined}>
          Income Statement
        </Link>
        <Link className="border-b-2 border-transparent py-2 aria-[current=page]:border-primary aria-[current=page]:font-semibold hover:underline"
          to={`/finance/reports/sales-expenses?${params}`} aria-current={section === 'sales-expenses' ? 'page' : undefined}>
          Sales &amp; Expenses
        </Link>
      </nav>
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
