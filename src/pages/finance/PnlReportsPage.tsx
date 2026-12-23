import { Fragment, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Empty, ErrorState, Loading, QueryState } from '../../components/ui/queryPrimitives'
import { Table, TableBody, TableCell, TableRow } from '../../components/ui/table'
import { usePnlReport } from '../../hooks/api/usePnlReports'
import { useRecapFilters } from '../../hooks/finance/useRecapFilters'
import { reportParams } from '../../hooks/finance/financePeriod'
import { formatIDR } from '../../lib/utils'
import type { FinanceScope, FinanceScopeOptions, PnlIncomeStatement } from '../../types/finance'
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
  const context = `${filters.scope}:${filters.period}`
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
        <QueryState query={report}>{data => 'lines' in data ? data.lines.length === 0 ? <Empty message="No income statement data." /> : <IncomeLines key={context} data={data} scope={filters.scope} scopes={scopes.data} />
          : <SalesExpensesReport key={context} data={data} params={params} scopes={scopes.data} />}</QueryState>
      )}
    </div>
  )
}

function IncomeLines({ data, scope, scopes }: { data: PnlIncomeStatement; scope: FinanceScope; scopes: FinanceScopeOptions | undefined }) {
  const [expanded, setExpanded] = useState<string[]>([])
  const toggle = (key: string) => setExpanded(current => current.includes(key) ? current.filter(item => item !== key) : [...current, key])
  return <Table><TableBody>{data.lines.map(line => (
            <Fragment key={line.key}>
              <TableRow>
                <th scope="row" className="p-4 text-left">{!scope.startsWith('entity:') && line.entities.length > 0 ? <button type="button" aria-expanded={expanded.includes(line.key)} onClick={() => toggle(line.key)}><span aria-hidden="true">{expanded.includes(line.key) ? '▾ ' : '▸ '}</span>{line.label}</button> : line.label}</th>
                <TableCell className="text-right">{line.amount === null ? '—' : formatIDR(line.amount)}</TableCell>
              </TableRow>
              {!scope.startsWith('entity:') && expanded.includes(line.key) && line.brands?.map(brand => (
                <Fragment key={brand.brand}>
                  <TableRow><th scope="row" className="pl-8 text-left font-normal"><button type="button" aria-expanded={expanded.includes(`${line.key}:${brand.brand}`)} onClick={() => toggle(`${line.key}:${brand.brand}`)}><span aria-hidden="true">{expanded.includes(`${line.key}:${brand.brand}`) ? '▾ ' : '▸ '}</span>{scopes?.brands.find(item => item.id === brand.brand)?.name ?? brand.brand}</button></th><TableCell className="text-right">{brand.amount === null ? '—' : formatIDR(brand.amount)}</TableCell></TableRow>
                  {expanded.includes(`${line.key}:${brand.brand}`) && brand.entities.map(item => <TableRow key={item.entity}><th scope="row" className="pl-12 text-left font-normal">{scopes?.entities.find(entity => entity.id === item.entity)?.name ?? item.entity}</th><TableCell className="text-right">{item.amount === null ? '—' : formatIDR(item.amount)}</TableCell></TableRow>)}
                </Fragment>
              ))}
              {!scope.startsWith('entity:') && expanded.includes(line.key) && !line.brands && line.entities.map(item => (
                <TableRow key={item.entity}>
                  <th scope="row" className="pl-8 text-left font-normal">
                    {scopes?.entities.find(entity => entity.id === item.entity)?.name ?? item.entity}
                  </th>
                  <TableCell className="text-right">{item.amount === null ? '—' : formatIDR(item.amount)}</TableCell>
                </TableRow>
              ))}
            </Fragment>
          ))}</TableBody></Table>
}
