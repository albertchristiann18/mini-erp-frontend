import { act, renderHook, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import {
  useAdvancePOStatus,
  useCheckPOTransition,
  useCreatePurchaseOrder,
  useFetchPhotoViaProxy,
  usePurchaseOrder,
  usePurchaseOrderSummary,
  usePurchaseOrders,
  usePurchaseOrdersFiltered,
  useReplenishment,
  useUpdatePurchaseOrder,
} from '../../../hooks/api/usePurchasing'
import { apiBaseUrl, createQueryWrapper, registerBrowserBlobServer } from '../../../test/apiHookTestUtils'
import { server } from '../../../test/mswServer'

registerBrowserBlobServer('purchasing-test-token')

const listResponse = { results: [], count: 0, next: null, previous: null }
const listEndpoint = `${apiBaseUrl}/purchase-order/`
const detailEndpoint = `${listEndpoint}po-8/`

describe('purchase order requests', () => {
  it('requests the chosen status and page, and waits for an enabled filtered search', async () => {
    const requests: URLSearchParams[] = []
    server.use(http.get(listEndpoint, ({ request }) => {
      requests.push(new URL(request.url).searchParams)
      return HttpResponse.json(listResponse)
    }))

    const { result, rerender } = renderHook(({ enabled }: { enabled: boolean }) => ({
      byStatus: usePurchaseOrders('ORDERED', 2),
      searched: usePurchaseOrdersFiltered({ search: 'PO-098', page_size: 10 }, { enabled }),
    }), { initialProps: { enabled: false }, wrapper: createQueryWrapper() })

    await waitFor(() => expect(result.current.byStatus.data).toEqual(listResponse))
    expect(requests.map(params => Object.fromEntries(params))).toEqual([
      { status: 'ORDERED', page: '2', page_size: '20' },
    ])

    rerender({ enabled: true })
    await waitFor(() => expect(result.current.searched.data).toEqual(listResponse))
    expect(Object.fromEntries(requests[1])).toEqual({ search: 'PO-098', page_size: '10' })
  })

  it('refreshes orders and returns the new order ID after creation', async () => {
    let orders = listResponse
    let requestBody: unknown
    server.use(
      http.get(listEndpoint, () => HttpResponse.json(orders)),
      http.post(listEndpoint, async ({ request }) => {
        requestBody = await request.json()
        orders = { ...orders, count: 1 }
        return HttpResponse.json({ id: 'po-8' }, { status: 201 })
      }),
    )
    const onCreated = vi.fn()
    const { result } = renderHook(() => ({
      orders: usePurchaseOrders(),
      create: useCreatePurchaseOrder(onCreated),
    }), { wrapper: createQueryWrapper() })

    await waitFor(() => expect(result.current.orders.data?.count).toBe(0))
    await act(async () => {
      await result.current.create.mutateAsync({ warehouse_id: 'wh-2', supplier_id: 'supplier-1' })
    })
    await waitFor(() => expect(result.current.orders.data?.count).toBe(1))
    expect(requestBody).toEqual({ warehouse_id: 'wh-2', supplier_id: 'supplier-1' })
    expect(onCreated).toHaveBeenCalledWith('po-8')
  })

  it('exposes a blocked transition and refreshes the order after an allowed advance', async () => {
    let status = 'DRAFT'
    const requests: unknown[] = []
    server.use(
      http.get(detailEndpoint, () => HttpResponse.json({ id: 'po-8', status })),
      http.post(`${detailEndpoint}check_transition/`, async ({ request }) => {
        requests.push(await request.json())
        return HttpResponse.json({ detail: 'Add at least one item before ordering.' }, { status: 400 })
      }),
      http.post(`${detailEndpoint}advance_status/`, async ({ request }) => {
        requests.push(await request.json())
        status = 'ORDERED'
        return HttpResponse.json({ id: 'po-8', status })
      }),
    )
    const { result } = renderHook(() => ({
      order: usePurchaseOrder('po-8'),
      check: useCheckPOTransition(),
      advance: useAdvancePOStatus(),
    }), { wrapper: createQueryWrapper() })

    await waitFor(() => expect(result.current.order.data?.status).toBe('DRAFT'))
    await act(async () => {
      await expect(result.current.check.mutateAsync({ id: 'po-8', status: 'ORDERED' })).rejects.toMatchObject({
        status: 400,
        message: 'Add at least one item before ordering.',
      })
    })
    expect(result.current.order.data?.status).toBe('DRAFT')

    await act(async () => { await result.current.advance.mutateAsync({ id: 'po-8', status: 'ORDERED' }) })
    await waitFor(() => expect(result.current.order.data?.status).toBe('ORDERED'))
    expect(requests).toEqual([{ status: 'ORDERED' }, { status: 'ORDERED' }])
  })

  it('saves a note as JSON and submits an attachment with its order metadata', async () => {
    let note = 'Original note'
    let body: unknown
    let attachment = ''
    server.use(
      http.get(detailEndpoint, () => HttpResponse.json({ id: 'po-8', note })),
      http.patch(detailEndpoint, async ({ request }) => {
        const contentType = request.headers.get('Content-Type')
        if (contentType?.includes('application/json')) {
          body = await request.json()
          note = 'Waiting on invoice'
        } else {
          attachment = await request.text()
          note = 'Invoice received'
        }
        return HttpResponse.json({ id: 'po-8', note })
      }),
    )
    const { result } = renderHook(() => ({
      order: usePurchaseOrder('po-8'),
      update: useUpdatePurchaseOrder(),
    }), { wrapper: createQueryWrapper() })

    await waitFor(() => expect(result.current.order.data?.note).toBe('Original note'))
    await act(async () => {
      await result.current.update.mutateAsync({ id: 'po-8', data: { note: 'Waiting on invoice' } })
    })
    await waitFor(() => expect(result.current.order.data?.note).toBe('Waiting on invoice'))
    expect(body).toEqual({ note: 'Waiting on invoice' })

    const file = new File(['invoice'], 'invoice.pdf', { type: 'application/pdf' })
    await act(async () => {
      await result.current.update.mutateAsync({
        id: 'po-8',
        data: {
          purchase_order_invoice_file: file,
          note: 'Invoice received',
          order_details: [{ id: 'line-1', ordered_qty: 2 }],
          buying_entity_id: null,
          delivery_order_file: null,
        },
      })
    })
    await waitFor(() => expect(result.current.order.data?.note).toBe('Invoice received'))
    expect(attachment).toContain('name="purchase_order_invoice_file"')
    expect(attachment).toContain('name="note"')
    expect(attachment).toContain('Invoice received')
    expect(attachment).toContain('[{"id":"line-1","ordered_qty":2}]')
    expect(attachment).toContain('name="buying_entity_id"\r\n\r\n\r\n')
    expect(attachment).not.toContain('name="delivery_order_file"')
  })

  it('passes the warehouse filter to replenishment and the purchase summary', async () => {
    const warehouseIds: (string | null)[] = []
    server.use(
      http.get(`${apiBaseUrl}/replenishment/`, ({ request }) => {
        warehouseIds.push(new URL(request.url).searchParams.get('warehouse_id'))
        return HttpResponse.json({ results: [{ variant_id: 'variant-3' }] })
      }),
      http.get(`${listEndpoint}summary/`, ({ request }) => {
        warehouseIds.push(new URL(request.url).searchParams.get('warehouse_id'))
        return HttpResponse.json({ upcoming_count: 2 })
      }),
    )
    const { result } = renderHook(() => ({
      stock: useReplenishment('wh-2'),
      summary: usePurchaseOrderSummary({ warehouse_id: 'wh-2' }),
    }), { wrapper: createQueryWrapper() })

    await waitFor(() => expect(result.current.stock.data?.results[0]?.variant_id).toBe('variant-3'))
    await waitFor(() => expect(result.current.summary.data?.upcoming_count).toBe(2))
    expect(warehouseIds).toEqual(['wh-2', 'wh-2'])
  })

  it('returns the selected variant photo and no image when its request fails', async () => {
    const requests: URLSearchParams[] = []
    server.use(http.get(`${apiBaseUrl}/product/product-3/photo-proxy/`, ({ request }) => {
      const dimensions = new URL(request.url).searchParams
      requests.push(dimensions)
      return dimensions.get('dim_value') === 'Navy Blue'
        ? new HttpResponse(new Uint8Array([1, 2, 3]), { headers: { 'Content-Type': 'image/png' } })
        : new HttpResponse(null, { status: 404 })
    }))
    const { result } = renderHook(useFetchPhotoViaProxy)

    await expect(result.current('product-3', 'Color', 'Navy Blue')).resolves.toBe('data:image/png;base64,AQID')
    await expect(result.current('product-3')).resolves.toBeNull()
    expect(requests.map(params => Object.fromEntries(params))).toEqual([
      { dim_key: 'Color', dim_value: 'Navy Blue' },
      {},
    ])
  })
})
