import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/ui/table'
import type { SkippedShopeeOrder } from '../../types/finance'

export function SkippedShopeeOrders({ orders, note }: { orders: SkippedShopeeOrder[]; note: string }) {
  if (!orders.length) return null
  return (
    <div className="space-y-2">
      <p>{note}</p>
      <Table aria-label="Skipped orders">
        <TableHeader>
          <TableRow>
            <TableHead>Order number</TableHead>
            <TableHead>Reason</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {orders.map((order, index) => (
            <TableRow key={`${order.order_number}:${index}`}>
              <TableCell>{order.order_number}</TableCell>
              <TableCell>{order.reason}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}
