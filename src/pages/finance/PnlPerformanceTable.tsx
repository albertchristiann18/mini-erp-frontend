import { Fragment, useState } from 'react'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/ui/table'
import { formatIDR } from '../../lib/utils'
import type { FinanceScope, FinanceScopeOptions, PnlPerformanceMonth, PnlPerformanceRatio } from '../../types/finance'

type Row = PnlPerformanceMonth | PnlPerformanceRatio
type EntityRow = Row & { entity: string }
const percent = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 2 })

const monthColumns = [
  ['gross', 'Gross Revenue'], ['net', 'Net Revenue'], ['cogs', 'COGS'], ['exp_interest', 'Exp & Interest'],
  ['pl', 'P/L'], ['pl_pct', 'P/L %'], ['growth', 'Growth vs LM'],
] as const satisfies readonly (readonly [keyof PnlPerformanceMonth, string])[]
const ratioColumns = [
  ['cogs_sales', 'COGS Sales %'], ['cogs_endorse', 'COGS Endorse %'], ['marketing', 'Marketing %'],
  ['salary', 'Salary %'], ['operational', 'Ops %'], ['interest', 'Loan Int %'], ['other_expense', 'Others %'],
] as const satisfies readonly (readonly [keyof PnlPerformanceRatio, string])[]

export function PnlPerformanceTable({ rows, scope, scopes, ratios = false }: {
  rows: Row[]; scope: FinanceScope; scopes: FinanceScopeOptions | undefined; ratios?: boolean
}) {
  const [expanded, setExpanded] = useState<string[]>([])
  const columns = ratios ? ratioColumns : monthColumns
  function toggle(key: string) {
    setExpanded(current => current.includes(key) ? current.filter(item => item !== key) : [...current, key])
  }
  function cells(row: Row) {
    function cell(key: string, value: `${number}` | null, percentage: boolean) {
      return <TableCell key={key} className="text-right tabular-nums">{value == null ? '—' : percentage ? percent.format(Number(value)) : formatIDR(value)}</TableCell>
    }
    return 'gross' in row
      ? monthColumns.map(([key]) => cell(key, row[key], key === 'pl_pct' || key === 'growth'))
      : ratioColumns.map(([key]) => cell(key, row[key], true))
  }
  function entityRows(entities: EntityRow[]) {
    return entities.map(item => <TableRow key={item.entity}><th scope="row" className="pl-12 text-left font-normal">{scopes?.entities.find(entity => entity.id === item.entity)?.name ?? item.entity}</th>{cells(item)}</TableRow>)
  }
  return <Table aria-label={ratios ? 'Ratios' : 'P&L Performance'}>
    <TableHeader><TableRow><TableHead>Month</TableHead>{columns.map(([key, label]) => <TableHead key={key} className="text-right">{label}</TableHead>)}</TableRow></TableHeader>
    <TableBody>{rows.map(row => {
      const entities = row.entities ?? []
      const open = expanded.includes(row.month)
      return <Fragment key={row.month}>
        <TableRow><th scope="row" className="text-left font-normal">{entities.length ? <button type="button" aria-expanded={open} onClick={() => toggle(row.month)}>{row.month}</button> : row.month}</th>{cells(row)}</TableRow>
        {open && (scope === 'company' ? <>
          {scopes?.brands.map(brand => {
            const members = entities.filter(item => scopes.entities.some(entity => entity.id === item.entity && entity.brand_id === brand.id))
            const key = `${row.month}:${brand.id}`
            return members.length > 0 && <Fragment key={key}>
              <TableRow><th scope="row" className="pl-8 text-left font-normal"><button type="button" aria-expanded={expanded.includes(key)} onClick={() => toggle(key)}>{brand.name}</button></th><TableCell colSpan={columns.length} /></TableRow>
              {expanded.includes(key) && entityRows(members)}
            </Fragment>
          })}
          {entityRows(entities.filter(item => !scopes?.entities.some(entity => entity.id === item.entity && scopes?.brands.some(brand => brand.id === entity.brand_id))))}
        </> : entityRows(entities))}
      </Fragment>
    })}</TableBody>
  </Table>
}
