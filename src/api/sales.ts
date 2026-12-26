import { http } from '../lib/http'
import type { SalesOrder, SalesOrderCreatePayload, SalesOrderCreateResult, SalesOrderSummary, SalesReturn } from '../types/sales'
import type { PaginatedResponse } from '../types/inventory'

export const getSalesOrders = (params?: Record<string, string | number>): Promise<PaginatedResponse<SalesOrder>> =>
  http.get<PaginatedResponse<SalesOrder>>('/sales-orders/', { params })

export const getSalesOrderSummary = (params: { date_from: string; date_to: string }): Promise<SalesOrderSummary> =>
  http.get<SalesOrderSummary>('/sales-orders/summary/', { params })

export const getSalesOrder = (id: string): Promise<SalesOrder> =>
  http.get<SalesOrder>(`/sales-orders/${encodeURIComponent(id)}/`)

export const createSalesOrder = (data: SalesOrderCreatePayload): Promise<SalesOrderCreateResult> =>
  http.post<SalesOrderCreateResult>('/sales-orders/', data)

export const updateSalesOrder = (id: string, data: unknown): Promise<SalesOrder> =>
  http.patch<SalesOrder>(`/sales-orders/${id}/`, data)

export const confirmSalesOrder = (id: string, occurred_at?: string): Promise<unknown> =>
  http.post(`/sales-orders/${id}/confirm/`, occurred_at ? { occurred_at } : undefined)

export const cancelSalesOrder = (id: string, occurred_at?: string): Promise<unknown> =>
  http.post(`/sales-orders/${id}/cancel/`, occurred_at ? { occurred_at } : undefined)

export const getReturns = (params?: Record<string, string | number>): Promise<PaginatedResponse<SalesReturn>> =>
  http.get<PaginatedResponse<SalesReturn>>('/sales-returns/', { params })
