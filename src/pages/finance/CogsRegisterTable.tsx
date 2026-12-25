import { Lock, Pencil } from 'lucide-react'
import { OrderNumber } from '../../components/ui/OrderNumber'
import { Empty } from '../../components/ui/queryPrimitives'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/ui/table'
import { channelName } from '../../hooks/finance/financePeriod'
import { formatIDR } from '../../lib/utils'
import type { CogsListing, CogsSalesEvent, FinanceScope, FinanceScopeOptions } from '../../types/finance'
import type { MarketplaceConnection } from '../../types/marketplace'

const date = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' })

const eventLabels: Record<CogsSalesEvent, string> = {
  SALE: 'Sale', CANCELLATION: 'Cancellation', RETURN: 'Return', REFUND: 'Refund', PRE_GO_LIVE_RELEASE: 'Pre-go-live release',
}

interface CogsRegisterTableProps { listing: CogsListing; kind: 'sales' | 'endorse'; channels?: MarketplaceConnection[]; scopes?: FinanceScopeOptions; scope: FinanceScope }

function Money({ amount }: { amount: `${number}` }) {
  return <>{formatIDR(amount, 0)}</>
}

function Time({ value }: { value: string | null }) {
  if (value === null) return null
  return <time dateTime={value}>{date.format(new Date(value))}</time>
}

export function CogsRegisterTable({ listing, kind, channels, scopes, scope }: CogsRegisterTableProps) {
  const summary = listing.summary
  const headings = kind === 'sales'
    ? ['Confirmed date/time (WIB)', 'Order ID', 'Event', 'Event date/time (WIB)', 'Channel', 'SKU', 'Qty', 'COGS/unit', 'COGS × Qty', 'FIFO layers', 'Gross', 'Refund', 'Status']
    : ['Date (WIB)', 'SKU', 'Item', 'Qty', 'COGS (FIFO)', 'Notes', 'Status']
  if (!scope.startsWith('entity:')) headings.unshift('Entity')
  return <>
    {summary && <dl className="flex flex-wrap gap-4 rounded-md border bg-muted/30 p-4 text-sm">
      {([
        ['Confirmed Gross', summary.confirmed_gross], ['Confirmed COGS', summary.confirmed_cogs],
        ['Cancellation Gross', summary.cancellation_gross], ['Cancellation COGS', summary.cancellation_cogs],
        ['Returned COGS', summary.returned_cogs], ['Pre-go-live release Gross', summary.pre_go_live_release_gross],
        ['Pre-go-live release COGS', summary.pre_go_live_release_cogs], ['Gross', summary.gross],
        ['Refund', summary.refunds], ['COGS', summary.cogs],
      ] as const).map(([label, amount]) => <div key={label}>
        <dt>{label}</dt>
        <dd className="font-medium tabular-nums">{label === 'Refund' ? '− ' : ''}<Money amount={amount} /></dd>
      </div>)}
    </dl>}
    {listing.results.length === 0 ? <Empty message="No entries match these filters." /> : <div className="rounded-md border"><Table aria-label={`COGS ${kind}`}>
      <TableHeader><TableRow>{headings.map(label => <TableHead key={label}>{label}</TableHead>)}</TableRow></TableHeader>
      <TableBody>{listing.results.map(row => <TableRow key={'confirmed' in row ? `${row.event}-${row.id}` : row.id}>
        {!scope.startsWith('entity:') && <TableCell>{scopes?.entities.find(entity => entity.id === row.entity)?.name ?? 'Entity'}</TableCell>}
        {'confirmed' in row ? <>
          <TableCell><Time value={row.confirmed} /></TableCell>
          <TableCell><OrderNumber number={row.order_number} typed={row.marketplace_order_number} /></TableCell>
          <TableCell>{eventLabels[row.event]}</TableCell>
          <TableCell><Time value={row.occurred_at} /></TableCell>
          <TableCell>{channelName(row.channel, channels)}</TableCell>
          <TableCell>{row.sku}</TableCell>
          <TableCell>{row.quantity}</TableCell>
          <TableCell><Money amount={row.cogs_per_unit} /></TableCell>
          <TableCell><Money amount={row.cogs} /></TableCell>
          <TableCell>
            {!row.fifo_layers_complete && <span>Available FIFO layers</span>}
            {row.fifo_layers.map(layer => <div key={layer.id}>
              {layer.quantity} × <Money amount={layer.cogs_per_unit} /> = <Money amount={layer.cogs} />
            </div>)}
          </TableCell>
          <TableCell><Money amount={row.gross} /></TableCell>
          <TableCell>{row.refund !== null && <Money amount={row.refund} />}</TableCell>
        </> : <>
          <TableCell><Time value={row.date} /></TableCell>
          <TableCell>{row.sku}</TableCell>
          <TableCell>{row.item}</TableCell>
          <TableCell>{row.quantity}</TableCell>
          <TableCell><Money amount={row.cogs} /></TableCell>
          <TableCell>{row.notes || '—'}</TableCell>
        </>}
        <TableCell><span className="inline-flex items-center gap-1">
          {row.status === 'CLOSED' ? <Lock aria-hidden="true" className="h-4 w-4" /> : <Pencil aria-hidden="true" className="h-4 w-4" />}
          {row.status === 'CLOSED' ? 'Closed' : 'Open'}
        </span></TableCell>
      </TableRow>)}</TableBody>
    </Table></div>}
  </>
}
