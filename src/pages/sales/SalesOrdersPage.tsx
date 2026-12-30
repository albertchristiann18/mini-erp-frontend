import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useSalesOrders, useSalesOrder } from '../../hooks/api/useSales'
import { useAuth } from '../../contexts/AuthContext'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/ui/table'
import { Badge } from '../../components/ui/badge'
import { Button } from '../../components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../components/ui/select'
import { Pagination } from '../../components/Pagination'
import { SalesOrderFormModal } from './SalesOrderFormModal'
import { SaleActionDialog, type SaleAction } from './SaleActionDialog'
import { PlatformBadge } from '../../components/ui/PlatformBadge'
import { OrderNumber } from '../../components/ui/OrderNumber'
import { formatIDR, formatDate } from '../../lib/utils'
import { Plus } from 'lucide-react'
import { Loading, ErrorState, Empty } from '../../components/ui/queryPrimitives'
import type { SalesOrder, SOStatus } from '../../types/sales'
import type { BadgeProps } from '../../components/ui/badge'
import type { ApiError } from '../../lib/errors'

const statusVariant: Record<SOStatus, BadgeProps['variant']> = {
  PENDING: 'secondary',
  CONFIRMED: 'info',
  SHIPPING: 'warning',
  DELIVERED: 'info',
  COMPLETED: 'success',
  CANCELLED: 'destructive',
  RETURNED: 'warning',
}

export default function SalesOrdersPage() {
  const { user } = useAuth()
  const [status, setStatus] = useState<SOStatus | 'ALL'>('ALL')
  const [page, setPage] = useState(1)
  const [showModal, setShowModal] = useState(false)
  const [saleAction, setSaleAction] = useState<{ action: SaleAction; order: SalesOrder }>()
  const [searchParams, setSearchParams] = useSearchParams()
  const orderId = searchParams.get('order')
  const list = useSalesOrders(status === 'ALL' ? undefined : status, page, !orderId)
  const single = useSalesOrder(orderId ?? '')
  const { isLoading, isError, error, refetch } = orderId ? single : list
  const orders = orderId ? single.data && [single.data] : list.data?.results
  const totalPages = list.data ? Math.ceil(list.data.count / 20) : 1

  function renderTableBody() {
    if (isLoading) {
      return (
        <TableRow>
          <TableCell colSpan={8}><Loading /></TableCell>
        </TableRow>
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
    if (!orders?.length) {
      return (
        <TableRow>
          <TableCell colSpan={8}><Empty message="No sales orders found." /></TableCell>
        </TableRow>
      )
    }
    return orders.map(so => (
      <TableRow key={so.id}>
        <TableCell className="font-mono text-xs"><OrderNumber number={so.order_number} typed={so.marketplace_order_number} /></TableCell>
        <TableCell><PlatformBadge platform={so.platform} /></TableCell>
        <TableCell>—</TableCell>
        <TableCell><Badge variant={statusVariant[so.status]}>{so.status}</Badge></TableCell>
        <TableCell className="text-right">{formatIDR(so.net_revenue)}</TableCell>
        <TableCell className="text-right">{formatIDR(so.gross_profit)}</TableCell>
        <TableCell className="text-muted-foreground text-xs">{formatDate(so.order_date)}</TableCell>
        {user?.is_staff && (
          <TableCell>
            <div className="flex items-center gap-1">
              {so.status === 'PENDING' && (
                <Button size="sm" variant="outline" className="text-xs h-7 px-2"
                  onClick={() => setSaleAction({ action: 'confirm', order: so })}
                >
                  Confirm
                </Button>
              )}
              {!['COMPLETED', 'CANCELLED', 'RETURNED'].includes(so.status) && (
                <Button size="sm" variant="ghost" className="text-xs h-7 px-2 text-red-500 hover:text-red-600"
                  onClick={() => setSaleAction({ action: 'cancel', order: so })}
                >
                  Cancel
                </Button>
              )}
            </div>
          </TableCell>
        )}
      </TableRow>
    ))
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          {orderId ? (
            <Button size="sm" variant="outline" onClick={() => setSearchParams({})}>Show all orders</Button>
          ) : <>
            <Select value={status} onValueChange={v => { setStatus(v as SOStatus | 'ALL'); setPage(1) }}>
              <SelectTrigger className="w-40">
                <SelectValue placeholder="Filter status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Status</SelectItem>
                {(['PENDING', 'CONFIRMED', 'SHIPPING', 'DELIVERED', 'COMPLETED', 'CANCELLED', 'RETURNED'] as SOStatus[]).map(s => (
                  <SelectItem key={s} value={s}>{s}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <span className="text-sm text-muted-foreground">{list.data?.count ?? 0} orders</span>
          </>}
        </div>
        {user?.is_staff && (
          <Button size="sm" onClick={() => setShowModal(true)}>
            <Plus className="h-4 w-4 mr-1" /> New Order
          </Button>
        )}
      </div>

      <div className="rounded-lg border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Order Number</TableHead>
              <TableHead>Platform</TableHead>
              <TableHead>Channel</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Net Revenue</TableHead>
              <TableHead className="text-right">Gross Profit</TableHead>
              <TableHead>Date</TableHead>
              {user?.is_staff && <TableHead>Actions</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {renderTableBody()}
          </TableBody>
        </Table>
      </div>
      {!orderId && <Pagination page={page} totalPages={totalPages} onPageChange={setPage} isLoading={isLoading} />}
      <SalesOrderFormModal open={showModal} onClose={() => setShowModal(false)} />
      {saleAction && <SaleActionDialog {...saleAction} onClose={() => setSaleAction(undefined)} />}
    </div>
  )
}
