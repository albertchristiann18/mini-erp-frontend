import { Fragment } from 'react'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/ui/table'
import { cn, formatDate, formatIDR } from '../../lib/utils'
import type { FinancialPosition, FinancialPositionLedgerRow, FinancialPositionLine } from '../../types/finance'

function amount(value: `${number}` | null) {
  return value === null ? 'Unavailable' : formatIDR(value)
}

function Lines({ title, lines }: { title: string; lines: FinancialPositionLine[] }) {
  return (
    <section>
      <h3 className="mb-2 font-semibold">{title}</h3>
      <Table><TableBody>
        {lines.map(line => (
          <Fragment key={line.key}>
            <TableRow className={cn(['total', 'difference', 'closing'].includes(line.key) && 'border-t font-semibold')}>
              <th scope="row" className="py-1 text-left">{line.label}</th>
              <TableCell className="px-0 py-1 text-right tabular-nums">{amount(line.amount)}</TableCell>
            </TableRow>
            {line.rows?.map((row, index) => (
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

function LedgerSide({ title, rows }: { title: string; rows: FinancialPositionLedgerRow[] }) {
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
              <TableCell>{row.label}</TableCell>
              <TableCell className="text-right tabular-nums">{amount(row.amount)}</TableCell>
            </TableRow>
          ))}</TableBody>
        </Table>
      )}
    </div>
  )
}

export function FinancialPositionReport({ data }: { data: FinancialPosition }) {
  const re = data.re_statement
  return (
    <div className="space-y-6">
      <h2 className="text-xl font-semibold">Balance Sheet</h2>
      {data.assets.length === 0 && data.liabilities_equity.length === 0 && <p>No balance sheet data.</p>}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,20rem)]">
        <div className="grid gap-6 rounded-md border p-4 md:grid-cols-2">
          <Lines title="Assets" lines={data.assets} />
          <Lines title="Liabilities & Equity" lines={data.liabilities_equity} />
        </div>
        <aside className="h-fit rounded-md border p-4">
          <Lines title="Retained Earnings Statement" lines={[
            { key: 'opening', label: 'Opening', amount: re.opening },
            { key: 'net_profit', label: 'Net Profit', amount: re.net_profit },
            { key: 'adjustment_inventory', label: 'Adjustment Inventory', amount: re.adjustment_inventory },
            { key: 'closing', label: 'Closing', amount: re.closing },
          ]} />
        </aside>
      </div>
      <section className="space-y-4">
        <h2 className="text-lg font-semibold">History Transaction (Asset)</h2>
        {data.ledger_blocks.length === 0 && <p>No ledger transactions.</p>}
        {data.ledger_blocks.map(block => (
          <section key={block.block} className="rounded-md border p-4">
            <h3 className="mb-3 font-semibold">{block.block}</h3>
            <div className="grid gap-6 lg:grid-cols-2">
              <LedgerSide title="In" rows={block.in} />
              <LedgerSide title="Out" rows={block.out} />
            </div>
          </section>
        ))}
      </section>
    </div>
  )
}
