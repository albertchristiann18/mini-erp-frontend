import { act, renderHook, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { expect, it } from 'vitest'
import {
  useCancelSalesOrder, useConfirmSalesOrder, useCreateSalesOrder, useSalesOrder,
  useSalesOrders, useSalesOrdersFiltered, useSalesReturns,
} from '../../../hooks/api/useSales'
import { apiBaseUrl, createQueryWrapper, registerApiServer } from '../../../test/apiHookTestUtils'
import { server } from '../../../test/mswServer'
import type { SalesOrder, SalesReturn } from '../../../types/sales'
import { salesOrderFixture } from '../../../test/salesOrderFixture'

registerApiServer()

function page<T>(results: T[]) {
  return { count: results.length, next: null, previous: null, results }
}

it('refreshes the order list as an order is created, confirmed and cancelled', async () => {
  const newOrder = {
    warehouse_id: 'warehouse-1', order_date: '2026-03-01T02:30:00.000Z',
    items: [{ product_variant_id: 'variant-1', quantity: 2, selling_price: 12500, commission_fee: 0 }],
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

it('returns every order when the sale is split across business entities', async () => {
  const reply = { orders: [salesOrderFixture, { ...salesOrderFixture, id: 'o2' }] }
  server.use(http.post(`${apiBaseUrl}/sales-orders/`, () => HttpResponse.json(reply, { status: 201 })))
  const { result } = renderHook(() => useCreateSalesOrder(), { wrapper: createQueryWrapper() })

  await act(async () => {
    await expect(result.current.mutateAsync({
      warehouse_id: 'warehouse-1', order_date: '2026-03-01T02:30:00.000Z', items: [],
    })).resolves.toEqual(reply)
  })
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
  const dashboardOrders: SalesOrder[] = [{ ...salesOrderFixture, id: 'order-3', platform: 'SHOPEE' }]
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
      if (params.has('platform')) {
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
    dashboard: useSalesOrdersFiltered({ platform: 'SHOPEE', date_from: '2026-05-01', date_to: '2026-05-31' }),
    returns: useSalesReturns(2),
  }), { wrapper: createQueryWrapper() })
  await waitFor(() => {
    expect(result.current.orders.data?.results).toEqual(orders)
    expect(result.current.dashboard.data?.results).toEqual(dashboardOrders)
    expect(result.current.returns.data?.results).toEqual(returns)
  })
  expect(Object.fromEntries(orderParams ?? [])).toEqual({ status: 'PENDING', page: '3', page_size: '20' })
  expect(Object.fromEntries(dashboardParams ?? [])).toEqual({
    platform: 'SHOPEE', date_from: '2026-05-01', date_to: '2026-05-31',
  })
  expect(Object.fromEntries(returnParams ?? [])).toEqual({ page: '2', page_size: '20' })
})
