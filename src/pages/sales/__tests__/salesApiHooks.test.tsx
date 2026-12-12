import { act, renderHook, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { expect, it, vi } from 'vitest'
import {
  useCancelSalesOrder, useConfirmSalesOrder, useCreateSalesOrder, useSalesOrder,
  useSalesOrders, useSalesOrdersFiltered, useSalesReturns,
} from '../../../hooks/api/useSales'
import { useConfirmSalesOrderImport, usePreviewSalesOrderImport } from '../../../hooks/sales/useSales'
import { http as apiHttp } from '../../../lib/http'
import { apiBaseUrl, createQueryWrapper, registerApiServer } from '../../../test/apiHookTestUtils'
import { server } from '../../../test/mswServer'
import type { ExcelImportConfirmResponse, ExcelImportPreviewResponse, SalesOrder, SalesReturn } from '../../../types/sales'
import { salesOrderFixture } from '../../../test/salesOrderFixture'

registerApiServer()

function page<T>(results: T[]) {
  return { count: results.length, next: null, previous: null, results }
}

it('refreshes the order list as an order is created, confirmed and cancelled', async () => {
  const newOrder = {
    warehouse: 'warehouse-1', channel: 'DIRECT',
    items: [{ product_variant: 'variant-1', quantity: 2, selling_price: 12500, marketplace_fee: 0 }],
  }
  const pending: SalesOrder = { ...salesOrderFixture, id: 'order-1', status: 'PENDING' }
  const confirmed: SalesOrder = { ...pending, status: 'CONFIRMED' }
  const cancelled: SalesOrder = { ...pending, status: 'CANCELLED' }
  let orders: SalesOrder[] = []
  let created: unknown
  server.use(
    http.get(`${apiBaseUrl}/sales-orders/`, () => HttpResponse.json(page(orders))),
    http.post(`${apiBaseUrl}/sales-orders/`, async ({ request }) => {
      created = await request.json()
      orders = [pending]
      return HttpResponse.json(pending, { status: 201 })
    }),
    http.post(`${apiBaseUrl}/sales-orders/order-1/confirm/`, () => {
      orders = [confirmed]
      return HttpResponse.json(confirmed)
    }),
    http.post(`${apiBaseUrl}/sales-orders/order-1/cancel/`, () => {
      orders = [cancelled]
      return HttpResponse.json(cancelled)
    }),
  )
  const { result } = renderHook(() => ({
    orders: useSalesOrders(), create: useCreateSalesOrder(),
    confirm: useConfirmSalesOrder(), cancel: useCancelSalesOrder(),
  }), { wrapper: createQueryWrapper() })
  await waitFor(() => expect(result.current.orders.data?.results).toEqual([]))

  await act(async () => {
    await expect(result.current.create.mutateAsync(newOrder)).resolves.toEqual(pending)
  })
  expect(created).toEqual(newOrder)
  await waitFor(() => expect(result.current.orders.data?.results).toEqual([pending]))

  await act(async () => { await result.current.confirm.mutateAsync('order-1') })
  await waitFor(() => expect(result.current.orders.data?.results).toEqual([confirmed]))

  await act(async () => { await result.current.cancel.mutateAsync('order-1') })
  await waitFor(() => expect(result.current.orders.data?.results).toEqual([cancelled]))
})

it('loads the selected order and exposes a rejected cancellation', async () => {
  const order: SalesOrder = { ...salesOrderFixture, id: 'order-1', status: 'CONFIRMED' }
  server.use(
    http.get(`${apiBaseUrl}/sales-orders/order-1/`, () => HttpResponse.json(order)),
    http.post(`${apiBaseUrl}/sales-orders/order-1/cancel/`, () =>
      HttpResponse.json({ detail: 'The order has already shipped.' }, { status: 409 })),
  )
  const { result } = renderHook(() => ({
    order: useSalesOrder('order-1'), cancel: useCancelSalesOrder(),
  }), { wrapper: createQueryWrapper() })
  await waitFor(() => expect(result.current.order.data).toEqual(order))

  await act(async () => {
    await expect(result.current.cancel.mutateAsync('order-1')).rejects.toEqual({
      status: 409, message: 'The order has already shipped.',
    })
  })
  expect(result.current.order.data).toEqual(order)
})

it('requests the selected order status and page, dashboard filters and returns page', async () => {
  const orders: SalesOrder[] = [{ ...salesOrderFixture, id: 'order-2', status: 'PENDING' }]
  const dashboardOrders: SalesOrder[] = [{ ...salesOrderFixture, id: 'order-3', source_platform: 'SHOPEE' }]
  const returns: SalesReturn[] = [{
    id: 'return-1', sales_order: 'order-2', return_number: 'RET-001', status: 'REQUESTED',
    reason: 'Wrong item', return_date: null, items: [], cdate: '2026-05-02T00:00:00Z',
  }]
  let orderParams: URLSearchParams | undefined
  let dashboardParams: URLSearchParams | undefined
  let returnParams: URLSearchParams | undefined
  server.use(
    http.get(`${apiBaseUrl}/sales-orders/`, ({ request }) => {
      const params = new URL(request.url).searchParams
      if (params.has('source_platform')) {
        dashboardParams = params
        return HttpResponse.json(page(dashboardOrders))
      }
      orderParams = params
      return HttpResponse.json(page(orders))
    }),
    http.get(`${apiBaseUrl}/sales-returns/`, ({ request }) => {
      returnParams = new URL(request.url).searchParams
      return HttpResponse.json(page(returns))
    }),
  )
  const { result } = renderHook(() => ({
    orders: useSalesOrders('PENDING', 3),
    dashboard: useSalesOrdersFiltered({ source_platform: 'SHOPEE', date_from: '2026-05-01', date_to: '2026-05-31' }),
    returns: useSalesReturns(2),
  }), { wrapper: createQueryWrapper() })
  await waitFor(() => {
    expect(result.current.orders.data?.results).toEqual(orders)
    expect(result.current.dashboard.data?.results).toEqual(dashboardOrders)
    expect(result.current.returns.data?.results).toEqual(returns)
  })
  expect(Object.fromEntries(orderParams ?? [])).toEqual({ status: 'PENDING', page: '3', page_size: '20' })
  expect(Object.fromEntries(dashboardParams ?? [])).toEqual({
    source_platform: 'SHOPEE', date_from: '2026-05-01', date_to: '2026-05-31',
  })
  expect(Object.fromEntries(returnParams ?? [])).toEqual({ page: '2', page_size: '20' })
})

it('previews a spreadsheet and refreshes orders after importing with a resolved SKU', async () => {
  const file = new File(['spreadsheet contents'], 'orders.xlsx')
  const selection = { file, marketplaceId: 'store-1', warehouseId: 'warehouse-1' }
  const skuMappings = [{ shopee_sku: 'SHOPEE-001', variant_id: 'variant-1' }]
  const preview: ExcelImportPreviewResponse = {
    file_summary: { total_rows: 1, date_from: '2026-05-01', date_to: '2026-05-01' },
    new_orders: [{ order_number: 'SH-01', mapped_status: 'CONFIRMED', item_count: 1, order_date: '2026-05-01' }],
    unmatched_skus: [{ shopee_sku: 'SHOPEE-001', product_name: 'Canvas bag', order_number: 'SH-01' }],
    status_updates: [], cancellation_transitions: [], skipped_already_cancelled: 0,
  }
  const confirmation: ExcelImportConfirmResponse = {
    created: 1, updated: 0, skipped_cancelled: 0, skipped_unmatched: 0,
    stock_deducted_orders: 1, returns_queued: 0, errors: [],
  }
  const imported: SalesOrder = { ...salesOrderFixture, id: 'order-1', order_number: 'SH-01', status: 'CONFIRMED' }
  let orders: SalesOrder[] = []
  server.use(http.get(`${apiBaseUrl}/sales-orders/`, () => HttpResponse.json(page(orders))))
  const post = vi.spyOn(apiHttp, 'post')
    .mockResolvedValueOnce(preview)
    .mockImplementationOnce(async () => {
      orders = [imported]
      return confirmation
    })
  try {
    const { result } = renderHook(() => ({
      orders: useSalesOrders(), preview: usePreviewSalesOrderImport(), confirm: useConfirmSalesOrderImport(),
    }), { wrapper: createQueryWrapper() })
    await waitFor(() => expect(result.current.orders.data?.results).toEqual([]))

    await act(async () => {
      await expect(result.current.preview.mutateAsync(selection)).resolves.toEqual(preview)
    })
    const [previewPath, previewFields] = post.mock.calls[0]
    expect(previewPath).toBe('/sales-orders/import-preview/')
    expect(previewFields).toBeInstanceOf(FormData)
    const previewForm = previewFields as FormData
    expect(previewForm.get('file')).toBe(file)
    expect(previewForm.get('marketplace')).toBe('store-1')
    expect(previewForm.get('warehouse')).toBe('warehouse-1')
    expect(result.current.orders.data?.results).toEqual([])

    await act(async () => {
      await expect(result.current.confirm.mutateAsync({
        ...selection, skuMappings, skipUnmatched: false,
      })).resolves.toEqual(confirmation)
    })
    const [confirmPath, confirmFields] = post.mock.calls[1]
    expect(confirmPath).toBe('/sales-orders/import-confirm/')
    expect(confirmFields).toBeInstanceOf(FormData)
    const confirmForm = confirmFields as FormData
    expect(JSON.parse(String(confirmForm.get('sku_mappings')))).toEqual(skuMappings)
    expect(confirmForm.get('skip_unmatched')).toBe('false')
    expect(confirmForm.get('file')).toBe(file)
    expect(confirmForm.get('marketplace')).toBe('store-1')
    expect(confirmForm.get('warehouse')).toBe('warehouse-1')
    await waitFor(() => expect(result.current.orders.data?.results).toEqual([imported]))
  } finally {
    post.mockRestore()
  }
})
