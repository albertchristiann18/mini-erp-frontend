import { Badge } from '../../components/ui/badge'
import { Button } from '../../components/ui/button'
import { Empty } from '../../components/ui/queryPrimitives'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/ui/table'
import { jakartaDateTime } from '../../hooks/finance/financePeriod'
import { formatIDR } from '../../lib/utils'
import type { FinanceCashAccount, FinanceScopeOptions, RecapFilters, RecapListing, RecapRow } from '../../types/finance'
import { categoryOptions } from './recapOptions'

interface RecapTableProps {
  listing: RecapListing
  filters: RecapFilters
  accounts: FinanceCashAccount[]
  scopes: FinanceScopeOptions
  onEdit?: (row: RecapRow) => void
  onDelete?: (row: RecapRow) => void
}

export function RecapTable({ listing, filters, accounts, scopes, onEdit, onDelete }: RecapTableProps) {
  const opening = listing.opening
  const hasBalance = opening !== null
  const showEntity = !filters.scope.startsWith('entity:')
  const summary = [
    { label: 'Total in', amount: listing.totals.in },
    { label: 'Total out', amount: listing.totals.out },
    { label: filters.date_to ? `Balance at ${filters.date_to}` : 'Closing', amount: listing.closing },
    { label: 'Statement balance', amount: listing.statement_balance },
    { label: 'Difference', amount: listing.difference },
  ]

  return (
    <>
      <dl className="flex flex-wrap gap-4 rounded-md border bg-muted/30 p-4 text-sm">
        {summary.map(({ label, amount }) => amount != null && (
          <div key={label}>
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="font-medium tabular-nums">{formatIDR(amount)}</dd>
          </div>
        ))}
      </dl>
      {listing.results.length === 0 && <Empty message="No Recap transactions match these filters." />}
      {(hasBalance || listing.results.length > 0) && (
        <div className="rounded-md border">
          <Table aria-label="Recap transactions">
            <TableHeader>
              <TableRow>
                {['Date and time (WIB)', 'Account', ...(showEntity ? ['Entity'] : []), 'Category', 'Subcategory', 'Label', 'In/Out', 'Amount'].map(label => (
                  <TableHead key={label}>{label}</TableHead>
                ))}
                {hasBalance && <TableHead>Balance</TableHead>}
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {hasBalance && (
                <TableRow>
                  <TableCell colSpan={showEntity ? 8 : 7} className="font-medium">
                    {filters.date_from ? `Balance b/f ${filters.date_from}` : 'Opening'}
                  </TableCell>
                  <TableCell>{formatIDR(opening)}</TableCell>
                  <TableCell />
                </TableRow>
              )}
              {listing.results.map(row => {
                const account = accounts.find(option => option.id === row.cash_account)
                const entityId = row.entity ?? account?.business_entity_id
                const entity = scopes.entities.find(option => option.id === entityId)
                const closed = listing.statuses.find(status => status.entity === entityId)?.status === 'CLOSED'
                return (
                  <TableRow key={row.id}>
                    <TableCell>{jakartaDateTime(row.occurred_at)}</TableCell>
                    <TableCell>{account?.name ?? row.cash_account}</TableCell>
                    {showEntity && <TableCell>{entity?.name ?? '—'}</TableCell>}
                    <TableCell>{categoryOptions.find(category => category.id === row.category)?.name ?? row.category}</TableCell>
                    <TableCell>{row.subcategory_name ?? '—'}</TableCell>
                    <TableCell>{row.label || '—'}</TableCell>
                    <TableCell>{row.direction === 'IN' ? 'In' : 'Out'}</TableCell>
                    <TableCell className="tabular-nums">{formatIDR(row.amount)}</TableCell>
                    {hasBalance && <TableCell className="tabular-nums">{row.balance === undefined ? '—' : formatIDR(row.balance)}</TableCell>}
                    <TableCell>
                      {onEdit && !row.is_system && !closed ? (
                        <>
                          <Button variant="ghost" size="sm" aria-label={row.label ? `Edit ${row.label}` : 'Edit transaction'} onClick={() => onEdit(row)}>Edit</Button>
                          {onDelete && <Button variant="ghost" size="sm" aria-label={row.label ? `Delete ${row.label}` : 'Delete transaction'} onClick={() => onDelete(row)}>Delete</Button>}
                        </>
                      ) : <Badge variant="secondary">{row.is_system ? 'System' : closed ? 'Closed' : 'Manual'}</Badge>}
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  )
}
