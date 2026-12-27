import { useState } from 'react'
import { useAccountsPayable } from '../../hooks/api/useFinance'
import { useAuth } from '../../contexts/AuthContext'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/ui/table'
import { Badge } from '../../components/ui/badge'
import { Button } from '../../components/ui/button'
import { Pagination } from '../../components/Pagination'
import { RecordPaymentModal } from './RecordPaymentModal'
import { Loading, ErrorState, Empty } from '../../components/ui/queryPrimitives'
import { formatIDR, formatDate } from '../../lib/utils'
import type { AccountsPayable, APStatus } from '../../types/finance'
import type { BadgeProps } from '../../components/ui/badge'
import type { ApiError } from '../../lib/errors'

const statusVariant: Record<APStatus, BadgeProps['variant']> = {
  UNPAID: 'destructive',
  PARTIAL: 'warning',
  PAID: 'success',
}

export default function AccountsPayablePage() {
  const { user } = useAuth()
  const [page, setPage] = useState(1)
  const [paying, setPaying] = useState<AccountsPayable | null>(null)
  const canPay = user?.role === 'admin' || user?.role === 'finance'
  const { data, isLoading, isError, error, refetch } = useAccountsPayable(page)
  const totalPages = data ? Math.ceil(data.count / 20) : 1

  function renderTableBody() {
    if (isLoading) {
      return (
        <TableRow><TableCell colSpan={8}><Loading /></TableCell></TableRow>
      )
    }
    if (isError) {
      return (
        <TableRow>
          <TableCell colSpan={8}>
            <ErrorState error={error as unknown as ApiError} onRetry={refetch} />
          </TableCell>
        </TableRow>
      )
    }
    if (!data?.results.length) {
      return (
        <TableRow><TableCell colSpan={8}><Empty message="No payable records found." /></TableCell></TableRow>
      )
    }
    return data.results.map(ap => (
      <TableRow key={ap.id}>
        <TableCell className="font-mono text-xs">{ap.po_number}</TableCell>
        <TableCell>{ap.supplier_name ?? '—'}</TableCell>
        <TableCell><Badge variant={statusVariant[ap.status]}>{ap.status}</Badge></TableCell>
        <TableCell className="text-right">{formatIDR(ap.total_amount)}</TableCell>
        <TableCell className="text-right">{formatIDR(ap.paid_amount)}</TableCell>
        <TableCell className="text-right font-medium">{formatIDR(ap.remaining_amount)}</TableCell>
        <TableCell className="text-muted-foreground text-xs">{ap.due_date ? formatDate(ap.due_date) : '—'}</TableCell>
        {canPay && (
          <TableCell>
            {ap.status !== 'PAID' && (
              <Button size="sm" variant="outline" className="text-xs h-7 px-2"
                onClick={() => setPaying(ap)}
              >
                Pay
              </Button>
            )}
          </TableCell>
        )}
      </TableRow>
    ))
  }

  return (
    <div className="space-y-4">
      <div className="rounded-lg border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>PO Number</TableHead>
              <TableHead>Supplier</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead className="text-right">Paid</TableHead>
              <TableHead className="text-right">Remaining</TableHead>
              <TableHead>Due Date</TableHead>
              {canPay && <TableHead className="w-20" />}
            </TableRow>
          </TableHeader>
          <TableBody>{renderTableBody()}</TableBody>
        </Table>
      </div>
      <Pagination page={page} totalPages={totalPages} onPageChange={setPage} isLoading={isLoading} />
      {paying && (
        <RecordPaymentModal
          open
          onClose={() => setPaying(null)}
          apId={paying.id}
          remainingAmount={paying.remaining_amount}
          entityId={paying.buying_entity_id}
          entityName={paying.buying_entity_name}
        />
      )}
    </div>
  )
}
