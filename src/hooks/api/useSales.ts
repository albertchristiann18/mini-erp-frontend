import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import type { QueryClient } from '@tanstack/react-query'
import {
  getSalesOrders, getSalesOrder, getSalesOrderSummary,
  createSalesOrder, confirmSalesOrder, cancelSalesOrder,
  getReturns,
} from '../../api/sales'
import type { SalesOrderCreatePayload, SOStatus } from '../../types/sales'
import { salesOrderKeys, salesReturnKeys } from '../../lib/salesKeys'

// staleTime tiers — sales orders and returns are transactional/volatile
const STALE_VOLATILE = 0  // always fresh

export const useSalesOrders = (status?: SOStatus, page = 1, enabled = true) =>
  useQuery({
    enabled,
    queryKey: salesOrderKeys.list({ status, page }),
    queryFn: () => getSalesOrders({ ...(status ? { status } : {}), page, page_size: 20 }),
    staleTime: STALE_VOLATILE,
  })

export const useSalesOrder = (id: string) =>
  useQuery({
    queryKey: salesOrderKeys.detail(id),
    queryFn: () => getSalesOrder(id),
    enabled: !!id,
    staleTime: STALE_VOLATILE,
  })

export const useCreateSalesOrder = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (data: SalesOrderCreatePayload) => createSalesOrder(data),
    onSuccess: () => qc.invalidateQueries({ queryKey: salesOrderKeys.lists() }),
  })
}

const refreshSale = (qc: QueryClient, id: string) => Promise.all([
  qc.invalidateQueries({ queryKey: salesOrderKeys.lists() }),
  qc.invalidateQueries({ queryKey: salesOrderKeys.detail(id) }),
])

/** `occurred_at` omitted means now. */
interface SaleActionInput {
  id: string
  occurred_at?: string
}

export const useConfirmSalesOrder = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, occurred_at }: SaleActionInput) => confirmSalesOrder(id, occurred_at),
    onSuccess: (_, { id }) => refreshSale(qc, id),
  })
}

export const useCancelSalesOrder = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, occurred_at }: SaleActionInput) => cancelSalesOrder(id, occurred_at),
    onSuccess: (_, { id }) => refreshSale(qc, id),
  })
}

export const useSalesReturns = (page = 1) =>
  useQuery({
    queryKey: salesReturnKeys.list({ page }),
    queryFn: () => getReturns({ page, page_size: 20 }),
    staleTime: STALE_VOLATILE,
  })

export const useSalesOrdersFiltered = (params: Record<string, string | number>) =>
  useQuery({
    queryKey: salesOrderKeys.list(params),
    queryFn: () => getSalesOrders(params),
    staleTime: STALE_VOLATILE,
  })

// Keyed under lists() so every mutation that refreshes the order list refreshes the summary too
export const useSalesOrderSummary = (params: { date_from: string; date_to: string }) =>
  useQuery({
    queryKey: [...salesOrderKeys.lists(), 'summary', params],
    queryFn: () => getSalesOrderSummary(params),
    staleTime: STALE_VOLATILE,
  })
