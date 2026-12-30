import { act, renderHook, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import {
  useBusinessEntities, useCreateBusinessEntity, useDeleteBusinessEntity,
  useUpdateBusinessEntity,
} from '../../../hooks/api/inventory/businessEntities'
import { useCategories, useCreateCategory, useDeleteCategory, useUpdateCategory } from '../../../hooks/api/inventory/categories'
import {
  useDeleteDimensionImage, useDeleteProductPhoto, useDeleteVariantPhoto, useReorderProductPhotos,
  useUploadAnyProductPhoto, useUploadAnyVariantPhoto, useUploadDimensionImage, useUploadProductPhoto, useUploadVariantPhoto,
} from '../../../hooks/api/inventory/media'
import { useProduct, useProducts } from '../../../hooks/api/inventory/products'
import {
  useCreateProductSupplier, useDeleteProductSupplier, useProductSuppliers, useUpdateProductSupplier,
} from '../../../hooks/api/inventory/productSuppliers'
import {
  useAdjustStock, useAvgSales, useInventorySummary, useProductVariantStocks,
  useSearchVariantStocks, useStockClosingReport, useStockMovements,
} from '../../../hooks/api/inventory/stock'
import { useActiveSuppliers } from '../../../hooks/api/inventory/suppliers'
import {
  useAllVariants, useProductVariants, useSaveAnyVariants, useSaveVariants, useUpdateVariantPrice, useVariantSearch,
} from '../../../hooks/api/inventory/variants'
import { apiBaseUrl, createQueryWrapper, registerBrowserBlobServer } from '../../../test/apiHookTestUtils'
import { server } from '../../../test/mswServer'
import type { StockClosingRow } from '../../../types/inventory'

registerBrowserBlobServer('inventory-test-token')

const category = {
  id: 'category-1', name: 'Summer', category_code: 'SUM', company: 'company-1',
  description: '', is_active: true, cdate: '2026-02-01', udate: '2026-02-01',
}

function pageOf<T>(results: T[]) {
  return { count: results.length, results, next: null, previous: null }
}

describe('inventory API hooks', () => {
  it('loads the active suppliers of every page', async () => {
    const requests: string[] = []
    server.use(http.get(`${apiBaseUrl}/suppliers/`, ({ request }) => {
      const url = new URL(request.url)
      requests.push(url.search)
      const first = url.searchParams.get('page') === '1'
      return HttpResponse.json({
        ...pageOf([{ id: first ? 's1' : 's21' }]),
        next: first ? `${apiBaseUrl}/suppliers/?page=2` : null,
      })
    }))
    const { result } = renderHook(() => useActiveSuppliers(), { wrapper: createQueryWrapper() })
    await waitFor(() => expect(result.current.data?.map(s => s.id)).toEqual(['s1', 's21']))
    expect(requests).toEqual(['?active_only=true&page=1', '?active_only=true&page=2'])
  })

  it('refreshes warehouse stock after adjustment and keeps a search scoped to selected variants', async () => {
    let quantity = 7
    let adjustment: unknown
    const requests: URLSearchParams[] = []
    server.use(
      http.get(`${apiBaseUrl}/product-variants/`, ({ request }) => {
        requests.push(new URL(request.url).searchParams)
        return HttpResponse.json(pageOf([{ id: 'variant-1', total_available_qty: quantity }]))
      }),
      http.post(`${apiBaseUrl}/inventory/adjust-costed/`, async ({ request }) => {
        adjustment = await request.json()
        quantity = 3
        return HttpResponse.json({ available_qty: quantity })
      }),
    )
    const { result } = renderHook(() => ({
      stock: useProductVariantStocks({ warehouse: 'warehouse-2' }),
      search: useSearchVariantStocks(),
      adjust: useAdjustStock(),
    }), { wrapper: createQueryWrapper() })
    await waitFor(() => expect(result.current.stock.data?.results[0].total_available_qty).toBe(7))

    const selected = { variant_id: 'variant-1', warehouse_id: 'warehouse-2', type: 'min', qty: 4, reason: 'adjustment' } as const
    await act(async () => { await result.current.adjust.mutateAsync([selected]) })
    await waitFor(() => expect(result.current.stock.data?.results[0].total_available_qty).toBe(3))
    expect(adjustment).toEqual([selected])
    expect(requests.every(params => params.get('warehouse') === 'warehouse-2')).toBe(true)

    await act(async () => {
      const found = await result.current.search.mutateAsync({ warehouse: 'warehouse-2', search: 'red shirt' })
      expect(found.results[0]).toMatchObject({ id: 'variant-1', total_available_qty: 3 })
    })
    expect(requests.at(-1)?.get('search')).toBe('red shirt')
  })

  it('refreshes movement history after costed bulk stock updates for the selected warehouse', async () => {
    let movements: { id: string; qty: number }[] = []
    let updateBody: unknown
    const queries: URLSearchParams[] = []
    const summary = { warehouses: [], products: [], summary: {
      total_cogs_stock: 40_000, total_selling_price: 80_000, total_products: 1, total_variants: 2,
    } }
    server.use(
      http.get(`${apiBaseUrl}/stock-movements/`, ({ request }) => {
        queries.push(new URL(request.url).searchParams)
        return HttpResponse.json(pageOf(movements))
      }),
      http.post(`${apiBaseUrl}/inventory/adjust-costed/`, async ({ request }) => {
        updateBody = await request.json()
        movements = [{ id: 'move-1', qty: 4 }]
        return HttpResponse.json({ summary: { successful: 2, failed: 0 } })
      }),
      http.get(`${apiBaseUrl}/inventory-summary/`, () => HttpResponse.json(summary)),
    )
    const { result } = renderHook(() => ({
      movements: useStockMovements({ warehouse: 'warehouse-2', page: 1 }),
      bulkUpdate: useAdjustStock(),
      inventorySummary: useInventorySummary(),
    }), { wrapper: createQueryWrapper() })
    await waitFor(() => expect(result.current.movements.data?.count).toBe(0))
    await waitFor(() => expect(result.current.inventorySummary.data).toEqual(summary))

    const updates = [
      { variant_id: 'variant-1', warehouse_id: 'warehouse-2', qty: 4, type: 'add' as const, unit_cost: '12.34' },
      { variant_id: 'variant-2', warehouse_id: 'warehouse-2', qty: 2, type: 'min' as const, reason: 'endorse' as const },
    ]
    await act(async () => {
      await expect(result.current.bulkUpdate.mutateAsync(updates)).resolves.toEqual({
        summary: { successful: 2, failed: 0 },
      })
    })
    await waitFor(() => expect(result.current.movements.data?.results).toEqual(movements))
    expect(updateBody).toEqual(updates)
    expect(queries).toHaveLength(2)
    expect(queries.every(params => params.get('warehouse') === 'warehouse-2')).toBe(true)
  })

  it('refreshes supplier links after creating, updating, and removing a product supplier', async () => {
    const supplier = { id: 'link-1', supplier_id: 'supplier-2', supplier_name: 'Fabric Supplier', supplier_link: null }
    const updated = { ...supplier, supplier_link: 'https://example.test/fabric' }
    let suppliers: (typeof supplier | typeof updated)[] = []
    const queries: (string | null)[] = []
    const bodies: unknown[] = []
    const endpoint = `${apiBaseUrl}/product-suppliers/`
    server.use(
      http.get(endpoint, ({ request }) => {
        queries.push(new URL(request.url).searchParams.get('product_id'))
        return HttpResponse.json(pageOf(suppliers))
      }),
      http.post(endpoint, async ({ request }) => {
        bodies.push(await request.json())
        suppliers = [supplier]
        return HttpResponse.json(supplier, { status: 201 })
      }),
      http.patch(`${endpoint}link-1/`, async ({ request }) => {
        bodies.push(await request.json())
        suppliers = [updated]
        return HttpResponse.json(updated)
      }),
      http.delete(`${endpoint}link-1/`, () => {
        suppliers = []
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const { result } = renderHook(() => ({
      list: useProductSuppliers('product-4'),
      create: useCreateProductSupplier('product-4'),
      update: useUpdateProductSupplier('product-4'),
      remove: useDeleteProductSupplier('product-4'),
    }), { wrapper: createQueryWrapper() })
    await waitFor(() => expect(result.current.list.data?.results).toEqual([]))
    await act(async () => { await result.current.create.mutateAsync({ supplier_id: 'supplier-2' }) })
    await waitFor(() => expect(result.current.list.data?.results).toEqual([supplier]))
    await act(async () => {
      await result.current.update.mutateAsync({ id: 'link-1', supplier_link: 'https://example.test/fabric' })
    })
    await waitFor(() => expect(result.current.list.data?.results).toEqual([updated]))
    await act(async () => { await result.current.remove.mutateAsync('link-1') })
    await waitFor(() => expect(result.current.list.data?.results).toEqual([]))
    expect(bodies).toEqual([
      { product_id: 'product-4', supplier_id: 'supplier-2' }, { supplier_link: 'https://example.test/fabric' },
    ])
    expect(queries).toEqual(['product-4', 'product-4', 'product-4', 'product-4'])
  })

  it('reloads the searched entity list after creating, renaming, and removing a store', async () => {
    const entity = { id: 'entity-3', name: 'Travel Store', is_active: true }
    const renamed = { ...entity, name: 'Travel Outlet' }
    let entities: typeof entity[] = []
    const queries: (string | null)[] = []
    const bodies: unknown[] = []
    const endpoint = `${apiBaseUrl}/business-entities/`
    server.use(
      http.get(endpoint, ({ request }) => {
        queries.push(new URL(request.url).searchParams.get('search'))
        return HttpResponse.json(pageOf(entities))
      }),
      http.post(endpoint, async ({ request }) => {
        bodies.push(await request.json())
        entities = [entity]
        return HttpResponse.json(entity, { status: 201 })
      }),
      http.patch(`${endpoint}entity-3/`, async ({ request }) => {
        bodies.push(await request.json())
        entities = [renamed]
        return HttpResponse.json(renamed)
      }),
      http.delete(`${endpoint}entity-3/`, () => {
        entities = []
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const { result } = renderHook(() => ({
      entities: useBusinessEntities({ search: 'Travel' }),
      create: useCreateBusinessEntity(),
      update: useUpdateBusinessEntity(),
      remove: useDeleteBusinessEntity(),
    }), { wrapper: createQueryWrapper() })

    await waitFor(() => expect(result.current.entities.data?.results).toEqual([]))
    await act(async () => {
      await result.current.create.mutateAsync({ name: 'Travel Store' })
    })
    await waitFor(() => expect(result.current.entities.data?.results).toEqual([entity]))
    await act(async () => {
      await result.current.update.mutateAsync({ id: 'entity-3', data: { name: 'Travel Outlet' } })
    })
    await waitFor(() => expect(result.current.entities.data?.results).toEqual([renamed]))
    await act(async () => { await result.current.remove.mutateAsync('entity-3') })
    await waitFor(() => expect(result.current.entities.data?.results).toEqual([]))
    expect(bodies).toEqual([{ name: 'Travel Store' }, { name: 'Travel Outlet' }])
    expect(queries).toEqual(['Travel', 'Travel', 'Travel', 'Travel'])
  })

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

  it('shows uploaded product photos in the new order and removes a deleted photo', async () => {
    const cover = { id: 'photo-1', image_url: '/cover.png', order: 0, is_primary: true }
    const detail = { id: 'photo-2', image_url: '/detail.png', order: 1, is_primary: false }
    let photos = [cover]
    let uploadedImage = ''
    let requestedOrder: unknown
    server.use(
      http.get(`${apiBaseUrl}/product/product-1/`, () => HttpResponse.json({ id: 'product-1', photos })),
      http.post(`${apiBaseUrl}/product/product-1/photos/`, async ({ request }) => {
        uploadedImage = await request.text()
        photos = [cover, detail]
        return HttpResponse.json(detail, { status: 201 })
      }),
      http.patch(`${apiBaseUrl}/product/product-1/photos/photo-2/reorder/`, async ({ request }) => {
        requestedOrder = await request.json()
        photos = [detail, cover]
        return HttpResponse.json({})
      }),
      http.delete(`${apiBaseUrl}/product/product-1/photos/photo-1/`, () => {
        photos = [detail]
        return new HttpResponse(null, { status: 204 })
      }),
    )

    const { result } = renderHook(() => ({
      product: useProduct('product-1'),
      upload: useUploadProductPhoto('product-1'),
      reorder: useReorderProductPhotos('product-1'),
      remove: useDeleteProductPhoto('product-1'),
    }), { wrapper: createQueryWrapper() })
    await waitFor(() => expect(result.current.product.data?.photos).toEqual([cover]))

    await act(async () => {
      const image = new File(['pixels'], 'detail.png', { type: 'image/png' })
      await expect(result.current.upload.mutateAsync(image)).resolves.toEqual(detail)
    })
    expect(uploadedImage).toMatch(/name="image"[^\r\n]*\r?\nContent-Type: image\/png/)
    await waitFor(() => expect(result.current.product.data?.photos).toEqual([cover, detail]))

    await act(async () => {
      await result.current.reorder.mutateAsync(['photo-2', 'photo-1'])
    })
    expect(requestedOrder).toEqual({ photo_ids: ['photo-2', 'photo-1'] })
    await waitFor(() => expect(result.current.product.data?.photos).toEqual([detail, cover]))

    await act(async () => {
      await result.current.remove.mutateAsync('photo-1')
    })
    await waitFor(() => expect(result.current.product.data?.photos).toEqual([detail]))
  })

  it('saves and removes images for one variant and one dimension value', async () => {
    const variantPhoto = { photo_url: '/red-shirt.png' }
    const colorPhoto = { id: 'color-photo', dim_key: 'color', dim_value: 'Red', photo_url: '/red.png' }
    let variantUpload = ''
    let dimensionUpload = ''
    let deletedDimension: unknown
    server.use(
      http.post(`${apiBaseUrl}/product/product-1/variants/variant-red/photo/`, async ({ request }) => {
        variantUpload = await request.text()
        return HttpResponse.json(variantPhoto)
      }),
      http.delete(`${apiBaseUrl}/product/product-1/variants/variant-red/photo/`, () =>
        new HttpResponse(null, { status: 204 })),
      http.post(`${apiBaseUrl}/product/product-1/dimension-image/`, async ({ request }) => {
        dimensionUpload = await request.text()
        return HttpResponse.json(colorPhoto)
      }),
      http.delete(`${apiBaseUrl}/product/product-1/dimension-image/`, async ({ request }) => {
        deletedDimension = await request.json()
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const { result } = renderHook(() => ({
      uploadVariant: useUploadVariantPhoto('product-1'),
      removeVariant: useDeleteVariantPhoto('product-1'),
      uploadDimension: useUploadDimensionImage('product-1'),
      removeDimension: useDeleteDimensionImage('product-1'),
    }), { wrapper: createQueryWrapper() })
    const photo = new File(['pixels'], 'red.png', { type: 'image/png' })

    await act(async () => {
      await expect(result.current.uploadVariant.mutateAsync({ variantId: 'variant-red', image: photo })).resolves.toEqual(variantPhoto)
      await result.current.removeVariant.mutateAsync('variant-red')
      await expect(result.current.uploadDimension.mutateAsync({
        dimKey: 'color', dimValue: 'Red', photo,
      })).resolves.toEqual(colorPhoto)
      await result.current.removeDimension.mutateAsync({ dimKey: 'color', dimValue: 'Red' })
    })

    expect(variantUpload).toMatch(/name="image"[^\r\n]*\r?\nContent-Type: image\/png/)
    expect(dimensionUpload).toMatch(/name="dim_key"\r?\n\r?\ncolor/)
    expect(dimensionUpload).toMatch(/name="dim_value"\r?\n\r?\nRed/)
    expect(dimensionUpload).toMatch(/name="photo"[^\r\n]*\r?\nContent-Type: image\/png/)
    expect(deletedDimension).toEqual({ dim_key: 'color', dim_value: 'Red' })
  })

  it('returns a validation error when a purchasing row cannot save a photo for its product or variant', async () => {
    server.use(
      http.post(`${apiBaseUrl}/product/product-1/photos/`, () =>
        HttpResponse.json({ image: ['Unsupported image format.'] }, { status: 400 })),
      http.post(`${apiBaseUrl}/product/product-2/variants/variant-red/photo/`, () =>
        HttpResponse.json({ image: ['Unsupported image format.'] }, { status: 400 })),
    )
    const { result } = renderHook(() => ({
      product: useUploadAnyProductPhoto(),
      variant: useUploadAnyVariantPhoto(),
    }), { wrapper: createQueryWrapper() })
    const image = new File(['text'], 'notes.txt', { type: 'text/plain' })
    const error = { status: 400, fieldErrors: { image: 'Unsupported image format.' } }

    await act(async () => {
      await expect(result.current.product.mutateAsync({ productId: 'product-1', image })).rejects.toMatchObject(error)
      await expect(result.current.variant.mutateAsync({
        productId: 'product-2', variantId: 'variant-red', image,
      })).rejects.toMatchObject(error)
    })
  })

  it('loads the requested page, active variant list, and supplier search as separate results', async () => {
    server.use(http.get(`${apiBaseUrl}/product-variants/`, ({ request }) => {
      const params = new URL(request.url).searchParams
      const rows = []
      if (params.get('page') === '3' && params.get('page_size') === '12') rows.push({ id: 'variant-25' })
      if (params.get('is_active') === 'true') rows.push({ id: 'variant-active' })
      if (params.get('search') === 'shirt' && params.get('supplier_id') === 'supplier-1' && params.get('page_size') === '5') {
        rows.push({ id: 'variant-supplier' })
      }
      return HttpResponse.json({ count: rows.length, next: null, previous: null, results: rows })
    }))

    const { result, rerender } = renderHook(({ enabled }) => ({
      page: useProductVariants(3, 12),
      active: useAllVariants(),
      search: useVariantSearch({ search: 'shirt', supplier_id: 'supplier-1', page_size: 5 }, enabled),
    }), { wrapper: createQueryWrapper(), initialProps: { enabled: false } })
    await waitFor(() => {
      expect(result.current.page.data?.results).toEqual([{ id: 'variant-25' }])
      expect(result.current.active.data?.results).toEqual([{ id: 'variant-active' }])
    })
    expect(result.current.search.fetchStatus).toBe('idle')
    rerender({ enabled: true })
    await waitFor(() => expect(result.current.search.data?.results).toEqual([{ id: 'variant-supplier' }]))
  })

  it('refreshes displayed product and variant prices after updating a price', async () => {
    const variant = { id: 'variant-red', base_price: 20_000 }
    let savedVariant = variant
    let priceRequest: unknown
    server.use(
      http.get(`${apiBaseUrl}/product/product-1/`, () =>
        HttpResponse.json({ id: 'product-1', variants: [savedVariant] })),
      http.get(`${apiBaseUrl}/product/`, () =>
        HttpResponse.json({ count: 1, next: null, previous: null, results: [{ id: 'product-1', variants: [savedVariant] }] })),
      http.patch(`${apiBaseUrl}/product/product-1/update_variant_price/variant-red/`, async ({ request }) => {
        priceRequest = await request.json()
        savedVariant = { ...variant, base_price: 24_000 }
        return HttpResponse.json(savedVariant)
      }),
    )
    const { result } = renderHook(() => ({
      product: useProduct('product-1'),
      products: useProducts(),
      update: useUpdateVariantPrice(),
    }), { wrapper: createQueryWrapper() })
    await waitFor(() => {
      expect(result.current.product.data?.variants).toEqual([variant])
      expect(result.current.products.data?.results[0].variants).toEqual([variant])
    })
    await act(async () => {
      await expect(result.current.update.mutateAsync({
        productId: 'product-1', variantId: 'variant-red', basePrice: 24_000,
      })).resolves.toEqual({ id: 'variant-red', base_price: 24_000 })
    })
    expect(priceRequest).toEqual({ base_price: 24_000 })
    await waitFor(() => {
      expect(result.current.product.data?.variants?.[0].base_price).toBe(24_000)
      expect(result.current.products.data?.results[0].variants?.[0].base_price).toBe(24_000)
    })
  })

  it('saves variant options for both an existing product and a newly created product', async () => {
    let optionsByProduct: Record<string, unknown> = {}
    server.use(http.post(`${apiBaseUrl}/product/:productId/save_variants/`, async ({ request, params }) => {
      const productId = String(params.productId)
      optionsByProduct = { ...optionsByProduct, [productId]: await request.json() }
      return HttpResponse.json({
        product_id: productId, created: 1, updated: 0, deactivated: [], kept_with_stock: [],
      })
    }))
    const { result } = renderHook(() => ({
      existing: useSaveVariants('product-existing'),
      newlyCreated: useSaveAnyVariants(),
    }), { wrapper: createQueryWrapper() })
    const redOptions = {
      variant_options: { Color: ['Red'] },
      variants: [{ variant_values: { Color: 'Red' }, sku_variant_code: 'RED', base_price: 20_000 }],
    }
    const smallOptions = {
      variant_options: { Size: ['Small'] },
      variants: [{ variant_values: { Size: 'Small' }, sku_variant_code: 'S', base_price: 15_000 }],
    }
    await act(async () => {
      await expect(result.current.existing.mutateAsync(redOptions)).resolves.toMatchObject({
        product_id: 'product-existing', created: 1,
      })
      await expect(result.current.newlyCreated.mutateAsync({
        productId: 'product-new', data: smallOptions,
      })).resolves.toMatchObject({ product_id: 'product-new', created: 1 })
    })
    expect(optionsByProduct).toEqual({ 'product-existing': redOptions, 'product-new': smallOptions })
  })
})

describe('lists longer than one server page', () => {
  /** Serves `rows` 20 at a time, ignoring page_size as the server does. */
  function paged(path: string, rows: { id: string }[], asked: URLSearchParams[] = []) {
    server.use(http.get(`${apiBaseUrl}${path}`, ({ request }) => {
      const params = new URL(request.url).searchParams
      asked.push(params)
      const page = Number(params.get('page') ?? 1)
      return HttpResponse.json({
        count: rows.length, previous: null, results: rows.slice((page - 1) * 20, page * 20),
        next: page * 20 < rows.length ? `${apiBaseUrl}${path}?page=${page + 1}` : null,
      })
    }))
    return asked
  }
  const rows = Array.from({ length: 45 }, (_, index) => ({ id: `row-${index}` }))

  it('shows every active variant', async () => {
    const asked = paged('/product-variants/', rows)
    const { result } = renderHook(() => useAllVariants(), { wrapper: createQueryWrapper() })
    await waitFor(() => expect(result.current.data?.results).toEqual(rows))
    expect(asked.map(params => params.get('is_active'))).toEqual(['true', 'true', 'true'])
  })

  it('shows every category, but only the asked page to a paged screen', async () => {
    paged('/category/', rows)
    const { result } = renderHook(() => ({
      all: useCategories(), paged: useCategories({ page: 2 }),
    }), { wrapper: createQueryWrapper() })
    await waitFor(() => expect(result.current.all.data?.results).toEqual(rows))
    await waitFor(() => expect(result.current.paged.data?.results).toEqual(rows.slice(20, 40)))
  })

  it('finds every variant matching a stock search', async () => {
    const asked = paged('/product-variants/', rows)
    const { result } = renderHook(() => useSearchVariantStocks(), { wrapper: createQueryWrapper() })
    await act(async () => {
      expect((await result.current.mutateAsync({ search: 'shirt' })).results).toEqual(rows)
    })
    expect(asked.map(params => params.get('search'))).toEqual(['shirt', 'shirt', 'shirt'])
  })

  it('asks for the average sales of many variants in batches and merges them', async () => {
    const batches: number[] = []
    server.use(http.get(`${apiBaseUrl}/avg-sales/`, ({ request }) => {
      const ids = new URL(request.url).searchParams.get('variant_ids')!.split(',')
      batches.push(ids.length)
      return HttpResponse.json({ days: 7, date_from: '2026-01-01', results: ids.map(id => ({ variant_id: id })) })
    }))
    const ids = Array.from({ length: 250 }, (_, index) => `variant-${index}`)
    const { result } = renderHook(() => useAvgSales(ids, 7), { wrapper: createQueryWrapper() })
    await waitFor(() => expect(result.current.data?.results.map(row => row.variant_id)).toEqual(ids))
    expect(result.current.data?.date_from).toBe('2026-01-01')
    expect(batches).toEqual([100, 100, 50])
  })
})
