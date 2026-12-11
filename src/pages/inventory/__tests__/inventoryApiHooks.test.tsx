import { act, renderHook, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { useCategories, useCreateCategory, useDeleteCategory, useUpdateCategory } from '../../../hooks/api/inventory/categories'
import { useProducts } from '../../../hooks/api/inventory/products'
import { useAvgSales, useStockClosingReport } from '../../../hooks/api/inventory/stock'
import { apiBaseUrl, createQueryWrapper, registerApiServer } from '../../../test/apiHookTestUtils'
import { server } from '../../../test/mswServer'
import type { StockClosingRow } from '../../../types/inventory'

registerApiServer()

const category = {
  id: 'category-1', name: 'Summer', category_code: 'SUM', company: 'company-1',
  description: '', is_active: true, cdate: '2026-02-01', udate: '2026-02-01',
}

describe('inventory API hooks', () => {
  it('refreshes a filtered category list after creating, renaming, and deleting a category', async () => {
    let categories = [category]
    let createBody: unknown
    let updateBody: unknown
    let activeFilter: string | null = null
    const created = { ...category, id: 'category-2', name: 'Winter', category_code: 'WIN' }
    const renamed = { ...created, name: 'Cold weather' }
    server.use(
      http.get(`${apiBaseUrl}/category/`, ({ request }) => {
        activeFilter = new URL(request.url).searchParams.get('is_active')
        return HttpResponse.json({ count: categories.length, next: null, previous: null, results: categories })
      }),
      http.post(`${apiBaseUrl}/category/`, async ({ request }) => {
        createBody = await request.json()
        categories = [category, created]
        return HttpResponse.json(created, { status: 201 })
      }),
      http.patch(`${apiBaseUrl}/category/category-2/`, async ({ request }) => {
        updateBody = await request.json()
        categories = [category, renamed]
        return HttpResponse.json(renamed)
      }),
      http.delete(`${apiBaseUrl}/category/category-2/`, () => {
        categories = [category]
        return new HttpResponse(null, { status: 204 })
      }),
    )

    const { result } = renderHook(() => ({
      list: useCategories({ is_active: 'true' }),
      create: useCreateCategory(),
      update: useUpdateCategory(),
      remove: useDeleteCategory(),
    }), { wrapper: createQueryWrapper() })
    await waitFor(() => expect(result.current.list.data?.results).toEqual([category]))
    expect(activeFilter).toBe('true')

    await act(async () => {
      await expect(result.current.create.mutateAsync({ name: 'Winter', category_code: 'WIN' })).resolves.toEqual(created)
    })
    expect(createBody).toEqual({ name: 'Winter', category_code: 'WIN' })
    await waitFor(() => expect(result.current.list.data?.results).toEqual([category, created]))

    await act(async () => {
      await expect(result.current.update.mutateAsync({ id: 'category-2', data: { name: 'Cold weather' } })).resolves.toEqual(renamed)
    })
    expect(updateBody).toEqual({ name: 'Cold weather' })
    await waitFor(() => expect(result.current.list.data?.results).toEqual([category, renamed]))

    await act(async () => {
      await result.current.remove.mutateAsync('category-2')
    })
    await waitFor(() => expect(result.current.list.data?.results).toEqual([category]))
  })

  it('keeps existing categories when the server rejects a duplicate code', async () => {
    server.use(
      http.get(`${apiBaseUrl}/category/`, () =>
        HttpResponse.json({ count: 1, next: null, previous: null, results: [category] })),
      http.post(`${apiBaseUrl}/category/`, () =>
        HttpResponse.json({ category_code: ['This code is already in use.'] }, { status: 400 })),
    )

    const { result } = renderHook(() => ({
      list: useCategories(), create: useCreateCategory(),
    }), { wrapper: createQueryWrapper() })
    await waitFor(() => expect(result.current.list.data?.results).toEqual([category]))

    await act(async () => {
      await expect(result.current.create.mutateAsync({ name: 'Another summer', category_code: 'SUM' })).rejects.toMatchObject({
        status: 400, fieldErrors: { category_code: 'This code is already in use.' },
      })
    })
    expect(result.current.list.data?.results).toEqual([category])
  })

  it('requests products using the chosen page, search, category, and order', async () => {
    const product = { id: 'product-27', name: 'Red shirt' }
    let searchParams: URLSearchParams | undefined
    server.use(http.get(`${apiBaseUrl}/product/`, ({ request }) => {
      searchParams = new URL(request.url).searchParams
      return HttpResponse.json({ count: 27, next: null, previous: '?page=1', results: [product] })
    }))

    const { result } = renderHook(() => useProducts(2, 20, 'red shirt', 'category-1', '-name'), {
      wrapper: createQueryWrapper(),
    })
    await waitFor(() => expect(result.current.data?.results).toEqual([product]))
    expect(searchParams?.get('page')).toBe('2')
    expect(searchParams?.get('page_size')).toBe('20')
    expect(searchParams?.get('search')).toBe('red shirt')
    expect(searchParams?.get('category')).toBe('category-1')
    expect(searchParams?.get('ordering')).toBe('-name')
  })

  it.each([
    { scope: 'for the selected warehouse', warehouse: 'warehouse-1', expectedWarehouse: 'warehouse-1' },
    { scope: 'without a warehouse filter', warehouse: '', expectedWarehouse: null },
  ])('loads stock closing rows for the selected month $scope', async ({ warehouse, expectedWarehouse }) => {
    const rows: StockClosingRow[] = [{
      variant_id: 'variant-1',
      sku_variant_code: 'SHIRT-RED',
      variant_name: 'Red shirt',
      beginning_qty: 7,
      in_qty: 3,
      out_qty: 2,
      adj_qty: -1,
      after_qty: 7,
    }]
    let searchParams: URLSearchParams | undefined
    server.use(http.get(`${apiBaseUrl}/stock-movements/closing/`, ({ request }) => {
      searchParams = new URL(request.url).searchParams
      return HttpResponse.json(rows)
    }))

    const { result } = renderHook(() => useStockClosingReport('2024-02', warehouse), { wrapper: createQueryWrapper() })
    await waitFor(() => expect(result.current.data).toEqual(rows))
    expect(searchParams?.get('month')).toBe('2024-02')
    expect(searchParams?.get('warehouse')).toBe(expectedWarehouse)
  })

  it('waits for a variant selection before querying average sales', async () => {
    const response = {
      days: 7, date_from: '2026-02-01',
      results: [{ variant_id: 'variant-1', total_qty_sold: 14, avg_sales_per_day: 2 }],
    }
    let searchParams: URLSearchParams | undefined
    server.use(http.get(`${apiBaseUrl}/avg-sales/`, ({ request }) => {
      searchParams = new URL(request.url).searchParams
      return HttpResponse.json(response)
    }))

    const initialProps: { ids: string[] } = { ids: [] }
    const { result, rerender } = renderHook(({ ids }) => useAvgSales(ids, 7), {
      initialProps, wrapper: createQueryWrapper(),
    })
    expect(result.current.fetchStatus).toBe('idle')

    rerender({ ids: ['variant-1'] })
    await waitFor(() => expect(result.current.data).toEqual(response))
    expect(searchParams?.get('variant_ids')).toBe('variant-1')
    expect(searchParams?.get('days')).toBe('7')
  })
})
