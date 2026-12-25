import { act, renderHook, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { expect, it } from 'vitest'
import {
  useCancelSalesOrder, useConfirmSalesOrder, useCreateSalesOrder, useSalesOrder,
  useSalesOrders, useSalesOrdersFiltered, useSalesOrderSummary, useSalesReturns,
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
    marketplace_order_number: 'MP-1',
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

  await act(async () => { await result.current.confirm.mutateAsync({ id: 'order-1' }) })
  await waitFor(() => expect(result.current.orders.data?.results).toEqual([confirmed]))

  await act(async () => { await result.current.cancel.mutateAsync({ id: 'order-1' }) })
  await waitFor(() => expect(result.current.orders.data?.results).toEqual([cancelled]))
})

it('returns every order when the sale is split across business entities', async () => {
  const reply = { orders: [salesOrderFixture, { ...salesOrderFixture, id: 'o2' }] }
  server.use(http.post(`${apiBaseUrl}/sales-orders/`, () => HttpResponse.json(reply, { status: 201 })))
  const { result } = renderHook(() => useCreateSalesOrder(), { wrapper: createQueryWrapper() })

  await act(async () => {
    await expect(result.current.mutateAsync({
      marketplace_order_number: 'MP-1',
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
    await expect(result.current.cancel.mutateAsync({ id: 'order-1' })).rejects.toEqual({
      status: 409, message: 'The order has already shipped.',
    })
  })
  expect(result.current.order.data).toEqual(order)
})

it('refreshes the single-sale view after confirming and cancelling it', async () => {
  let order: SalesOrder = { ...salesOrderFixture, id: 'order-1', status: 'PENDING' }
  server.use(
    http.get(`${apiBaseUrl}/sales-orders/order-1/`, () => HttpResponse.json(order)),
    http.post(`${apiBaseUrl}/sales-orders/order-1/confirm/`, () => {
      order = { ...order, status: 'CONFIRMED' }
      return HttpResponse.json(order)
    }),
    http.post(`${apiBaseUrl}/sales-orders/order-1/cancel/`, () => {
      order = { ...order, status: 'CANCELLED' }
      return HttpResponse.json(order)
    }),
  )
  const { result } = renderHook(() => ({
    order: useSalesOrder('order-1'), confirm: useConfirmSalesOrder(), cancel: useCancelSalesOrder(),
  }), { wrapper: createQueryWrapper() })
  await waitFor(() => expect(result.current.order.data?.status).toBe('PENDING'))

  await act(async () => { await result.current.confirm.mutateAsync({ id: 'order-1' }) })
  await waitFor(() => expect(result.current.order.data?.status).toBe('CONFIRMED'))

  await act(async () => { await result.current.cancel.mutateAsync({ id: 'order-1' }) })
  await waitFor(() => expect(result.current.order.data?.status).toBe('CANCELLED'))
})

it('keeps an id taken from the URL inside the sales-orders path', async () => {
  const paths: string[] = []
  server.use(http.get(`${apiBaseUrl}/*`, ({ request }) => {
    paths.push(new URL(request.url).pathname)
    return HttpResponse.json(salesOrderFixture)
  }))
  const { result } = renderHook(() => useSalesOrder('../finance/x'), { wrapper: createQueryWrapper() })
  await waitFor(() => expect(result.current.isSuccess).toBe(true))

  expect(paths).toEqual([expect.stringMatching(/\/sales-orders\/\.\.%2Ffinance%2Fx\/$/)])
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

it('requests the sales summary for the chosen dates only', async () => {
  const summary = { total_orders: 150, net_revenue: '900.00', cancelled_orders: 30, daily_orders: [] }
  let sent: URLSearchParams | undefined
  server.use(http.get(`${apiBaseUrl}/sales-orders/summary/`, ({ request }) => {
    sent = new URL(request.url).searchParams
    return HttpResponse.json(summary)
  }))
  const { result } = renderHook(
    () => useSalesOrderSummary({ date_from: '2026-05-01', date_to: '2026-05-31' }),
    { wrapper: createQueryWrapper() },
  )

  await waitFor(() => expect(result.current.data).toEqual(summary))
  expect(Object.fromEntries(sent ?? [])).toEqual({ date_from: '2026-05-01', date_to: '2026-05-31' })
})

it('refreshes the sales summary as an order is created, confirmed and cancelled', async () => {
  let total = 0
  const change = () => {
    total += 1
    return HttpResponse.json(salesOrderFixture)
  }
  server.use(
    http.get(`${apiBaseUrl}/sales-orders/summary/`, () => HttpResponse.json({
      total_orders: total, net_revenue: '0.00', cancelled_orders: 0, daily_orders: [],
    })),
    http.post(`${apiBaseUrl}/sales-orders/`, change),
    http.post(`${apiBaseUrl}/sales-orders/order-1/confirm/`, change),
    http.post(`${apiBaseUrl}/sales-orders/order-1/cancel/`, change),
  )
  const { result } = renderHook(() => ({
    summary: useSalesOrderSummary({ date_from: '2026-05-01', date_to: '2026-05-31' }),
    create: useCreateSalesOrder(), confirm: useConfirmSalesOrder(), cancel: useCancelSalesOrder(),
  }), { wrapper: createQueryWrapper() })
  await waitFor(() => expect(result.current.summary.data?.total_orders).toBe(0))

  await act(async () => {
    await result.current.create.mutateAsync({
      marketplace_order_number: 'MP-1', warehouse_id: 'warehouse-1', order_date: '2026-03-01T02:30:00.000Z', items: [],
    })
  })
  await waitFor(() => expect(result.current.summary.data?.total_orders).toBe(1))

  await act(async () => { await result.current.confirm.mutateAsync({ id: 'order-1' }) })
  await waitFor(() => expect(result.current.summary.data?.total_orders).toBe(2))

  await act(async () => { await result.current.cancel.mutateAsync({ id: 'order-1' }) })
  await waitFor(() => expect(result.current.summary.data?.total_orders).toBe(3))
})
