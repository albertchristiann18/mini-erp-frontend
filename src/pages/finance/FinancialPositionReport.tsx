import { Fragment, useState } from 'react'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/ui/table'
import { cn, formatDate, formatIDR } from '../../lib/utils'
import type { FinanceScopeOptions, FinancialPosition, FinancialPositionLedgerRow, FinancialPositionLine } from '../../types/finance'

function amount(value: `${number}` | null) {
  return value === null ? 'Unavailable' : formatIDR(value)
}

function Lines({ title, lines, scopes, availableFrom }: { title: string; lines: FinancialPositionLine[]; scopes?: FinanceScopeOptions; availableFrom?: string | null }) {
  const [expanded, setExpanded] = useState<string[]>([])
  const toggle = (key: string) => setExpanded(current => current.includes(key) ? current.filter(item => item !== key) : [...current, key])
  const entities = (rows: NonNullable<FinancialPositionLine['entities']>, indent: string) => rows.map(row => (
    <Fragment key={row.entity}>
      <TableRow><th scope="row" className={cn('py-1 text-left font-normal', indent)}>{scopes?.entities.find(item => item.id === row.entity)?.name ?? row.entity}</th><TableCell className="px-0 py-1 text-right tabular-nums">{amount(row.amount)}</TableCell></TableRow>
      {row.rows?.map((detail, index) => <TableRow key={detail.id ?? index}><th scope="row" className="py-1 pl-16 text-left font-normal">{detail.label}</th><TableCell className="px-0 py-1 text-right tabular-nums">{amount(detail.amount)}</TableCell></TableRow>)}
    </Fragment>
  ))
  return (
    <section>
      <h3 className="mb-2 font-semibold">{title}</h3>
      <Table><TableBody>
        {lines.map(line => (
          <Fragment key={line.key}>
            <TableRow className={cn(['total', 'difference', 'closing'].includes(line.key) && 'border-t font-semibold')}>
              <th scope="row" className="py-1 text-left">{line.entities?.length ? <button type="button" aria-expanded={expanded.includes(line.key)} onClick={() => toggle(line.key)}><span aria-hidden="true">{expanded.includes(line.key) ? '▾ ' : '▸ '}</span>{line.label}</button> : line.label}</th>
              {/* Main lines only: the date is the latest across entities, so it may be false for one brand or entity. */}
              <TableCell className="px-0 py-1 text-right tabular-nums">{line.amount === null && availableFrom ? `Not available before ${formatDate(availableFrom)}` : amount(line.amount)}</TableCell>
            </TableRow>
            {expanded.includes(line.key) && line.brands?.map(brand => (
              <Fragment key={brand.brand}>
                <TableRow><th scope="row" className="py-1 pl-4 text-left font-normal"><button type="button" aria-expanded={expanded.includes(`${line.key}:${brand.brand}`)} onClick={() => toggle(`${line.key}:${brand.brand}`)}><span aria-hidden="true">{expanded.includes(`${line.key}:${brand.brand}`) ? '▾ ' : '▸ '}</span>{scopes?.brands.find(item => item.id === brand.brand)?.name ?? brand.brand}</button></th><TableCell className="px-0 py-1 text-right tabular-nums">{amount(brand.amount)}</TableCell></TableRow>
                {expanded.includes(`${line.key}:${brand.brand}`) && entities(brand.entities, 'pl-8')}
              </Fragment>
            ))}
            {expanded.includes(line.key) && !line.brands && line.entities && entities(line.entities, 'pl-4')}
            {!line.entities && line.rows?.map((row, index) => (
              <TableRow key={row.id ?? index}>
                <th scope="row" className="py-1 pl-4 text-left font-normal">{row.label}</th>
                <TableCell className="px-0 py-1 text-right tabular-nums">{amount(row.amount)}</TableCell>
              </TableRow>
            ))}
          </Fragment>
        ))}
      </TableBody></Table>
    </section>
  )
}

function LedgerSide({ title, rows, scopes }: { title: string; rows: FinancialPositionLedgerRow[]; scopes?: FinanceScopeOptions }) {
  return (
    <div>
      <h4 className="mb-1 font-semibold">{title}</h4>
      {rows.length === 0 ? <p className="text-sm text-muted-foreground">No transactions.</p> : (
        <Table>
          <TableHeader><TableRow>
            <TableHead>Date</TableHead><TableHead>Description</TableHead><TableHead className="text-right">Amount</TableHead>
          </TableRow></TableHeader>
          <TableBody>{rows.map((row, index) => (
            <TableRow key={index}>
              <TableCell>{row.timestamp ? formatDate(row.timestamp) : '—'}</TableCell>
              <TableCell><span>{row.label}</span>{row.entity && <> ({scopes?.entities.find(item => item.id === row.entity)?.name ?? row.entity})</>}</TableCell>
              <TableCell className="text-right tabular-nums">{amount(row.amount)}</TableCell>
            </TableRow>
          ))}</TableBody>
        </Table>
      )}
    </div>
  )
}

export function FinancialPositionReport({ data, scopes }: { data: FinancialPosition; scopes?: FinanceScopeOptions }) {
  const re = data.re_statement
  return (
    <div className="space-y-6">
      <h2 className="text-xl font-semibold">Balance Sheet</h2>
      {data.assets.length === 0 && data.liabilities_equity.length === 0 && <p>No balance sheet data.</p>}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,20rem)]">
        <div className="grid gap-6 rounded-md border p-4 md:grid-cols-2">
          <Lines title="Assets" lines={data.assets} scopes={scopes} availableFrom={data.stock_available_from} />
          <Lines title="Liabilities & Equity" lines={data.liabilities_equity} scopes={scopes} availableFrom={data.stock_available_from} />
        </div>
        <aside className="h-fit rounded-md border p-4">
          <Lines title="Retained Earnings Statement" scopes={scopes} lines={([
            ['opening', 'Opening'], ['net_profit', 'Net Profit'], ['adjustment_inventory', 'Adjustment Inventory'], ['closing', 'Closing'],
          ] as const).map(([key, label]) => ({ key, label, amount: re[key], entities: re.entities?.map(row => ({ entity: row.entity, amount: row[key] })), brands: re.brands?.map(brand => ({ brand: brand.brand, amount: brand[key], entities: brand.entities.map(row => ({ entity: row.entity, amount: row[key] })) })) }))} />
        </aside>
      </div>
      <section className="space-y-4">
        <h2 className="text-lg font-semibold">History Transaction (Asset)</h2>
        {data.ledger_blocks.length === 0 && <p>No ledger transactions.</p>}
        {data.ledger_blocks.map(block => (
          <section key={block.block} className="rounded-md border p-4">
            <h3 className="mb-3 font-semibold">{block.block}</h3>
            <div className="grid gap-6 lg:grid-cols-2">
              <LedgerSide title="In" rows={block.in} scopes={scopes} />
              <LedgerSide title="Out" rows={block.out} scopes={scopes} />
            </div>
          </section>
        ))}
      </section>
    </div>
  )
}
