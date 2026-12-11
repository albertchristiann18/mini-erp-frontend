import { http, HttpResponse } from 'msw'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { apiBaseUrl as baseUrl, registerApiServer } from '../../../test/apiHookTestUtils'
import { server } from '../../../test/mswServer'
import { http as apiHttp } from '../../../lib/http'
import {
  adjustStock,
  bulkUpdateInventory,
  deleteDimensionImage,
  getAvgSales,
  getProductVariantStocks,
  reorderProductPhotos,
  saveVariants,
  updateVariantPrice,
  uploadDimensionImage,
  uploadProductPhoto,
  uploadVariantPhoto,
} from '../../../api/inventory'

registerApiServer()
afterEach(() => vi.restoreAllMocks())

describe('inventory requests', () => {
  it('preserves the requested search and page for variant stock results', async () => {
    const page = { count: 21, next: null, previous: '?page=1', results: [{ id: 'variant-21', total_available_qty: 12 }] }
    let searchParams: URLSearchParams | undefined
    server.use(http.get(`${baseUrl}/product-variants/`, ({ request }) => {
      searchParams = new URL(request.url).searchParams
      return HttpResponse.json(page)
    }))

    await expect(getProductVariantStocks({ search: 'red & blue', page: 2, page_size: 20 })).resolves.toEqual(page)
    expect(searchParams?.get('search')).toBe('red & blue')
    expect(searchParams?.get('page')).toBe('2')
    expect(searchParams?.get('page_size')).toBe('20')
  })

  it('requests average sales for multiple variants over the selected window', async () => {
    const report = {
      days: 30,
      date_from: '2026-11-11',
      results: [{ variant_id: 'variant-red', sku_variant_code: 'RED', variant_name: 'Red', avg_sales_per_day: 1.5, total_qty_sold: 45, days: 30 }],
    }
    let searchParams: URLSearchParams | undefined
    server.use(http.get(`${baseUrl}/avg-sales/`, ({ request }) => {
      searchParams = new URL(request.url).searchParams
      return HttpResponse.json(report)
    }))

    await expect(getAvgSales(['variant-red', 'variant-blue'], 30)).resolves.toEqual(report)
    expect(searchParams?.get('variant_ids')).toBe('variant-red,variant-blue')
    expect(searchParams?.get('days')).toBe('30')
  })

  it('returns the partial success counts from a bulk stock adjustment', async () => {
    const summary = { summary: { successful: 1, failed: 1 } }
    let body: unknown
    server.use(http.post(`${baseUrl}/inventory/bulk_update/`, async ({ request }) => {
      body = await request.json()
      return HttpResponse.json(summary)
    }))

    await expect(bulkUpdateInventory([
      { variant_id: 'variant-red', warehouse_id: 'warehouse-1', qty: 4, type: 'add' },
      { variant_id: 'variant-blue', warehouse_id: 'warehouse-1', qty: 0, type: 'replace' },
    ])).resolves.toEqual(summary)
    expect(body).toEqual([
      { variant_id: 'variant-red', warehouse_id: 'warehouse-1', qty: 4, type: 'add' },
      { variant_id: 'variant-blue', warehouse_id: 'warehouse-1', qty: 0, type: 'replace' },
    ])
  })

  it('surfaces a rejected stock adjustment with its quantity error', async () => {
    let body: unknown
    server.use(http.post(`${baseUrl}/inventory/adjust/`, async ({ request }) => {
      body = await request.json()
      return HttpResponse.json({ qty: ['Insufficient stock.'] }, { status: 400 })
    }))

    await expect(adjustStock({
      variant_id: 'variant-red', warehouse_id: 'warehouse-1', type: 'min', qty: 12,
    })).rejects.toEqual({
      status: 400, message: 'Validation failed.', fieldErrors: { qty: 'Insufficient stock.' },
    })
    expect(body).toEqual({ variant_id: 'variant-red', warehouse_id: 'warehouse-1', type: 'min', qty: 12 })
  })

  it('updates the price of the addressed variant', async () => {
    let body: unknown
    server.use(http.patch(`${baseUrl}/product/product-1/update_variant_price/variant-red/`, async ({ request }) => {
      body = await request.json()
      return HttpResponse.json({ id: 'variant-red', base_price: 1200 })
    }))

    await expect(updateVariantPrice('product-1', 'variant-red', 1200)).resolves.toEqual({ id: 'variant-red', base_price: 1200 })
    expect(body).toEqual({ base_price: 1200 })
  })

  it('returns variants that the server kept active because they still have stock', async () => {
    const saved = { product_id: 'product-1', created: 1, updated: 0, deactivated: ['variant-gray'], kept_with_stock: ['variant-blue'] }
    let body: unknown
    server.use(http.post(`${baseUrl}/product/product-1/save_variants/`, async ({ request }) => {
      body = await request.json()
      return HttpResponse.json(saved)
    }))

    await expect(saveVariants('product-1', {
      variant_options: { Color: ['Red'] },
      variants: [{ variant_values: { Color: 'Red' }, sku_variant_code: 'RED', base_price: 1200 }],
    })).resolves.toEqual(saved)
    expect(body).toEqual({
      variant_options: { Color: ['Red'] },
      variants: [{ variant_values: { Color: 'Red' }, sku_variant_code: 'RED', base_price: 1200 }],
    })
  })

  it('sends the chosen primary photo and the complete photo order', async () => {
    let body: unknown
    server.use(http.patch(`${baseUrl}/product/product-1/photos/photo-2/reorder/`, async ({ request }) => {
      body = await request.json()
      return HttpResponse.json({ updated: true })
    }))

    await expect(reorderProductPhotos('product-1', ['photo-2', 'photo-1', 'photo-3'])).resolves.toEqual({ updated: true })
    expect(body).toEqual({ photo_ids: ['photo-2', 'photo-1', 'photo-3'] })
  })

  it.each([
    {
      target: 'product',
      path: '/product/product-1/photos/',
      upload: (image: File) => uploadProductPhoto('product-1', image),
      result: { id: 'photo-1', image_url: '/media/photo-1.webp', order: 0, is_primary: true },
    },
    {
      target: 'variant',
      path: '/product/product-1/variants/variant-red/photo/',
      upload: (image: File) => uploadVariantPhoto('product-1', 'variant-red', image),
      result: { photo_url: '/media/variant-red.webp' },
    },
  ])('uploads the selected image as multipart data for the $target', async ({ path, upload, result }) => {
    // Inspect FormData at the HTTP boundary because the Node adapter cannot send jsdom files.
    const post = vi.spyOn(apiHttp, 'post').mockResolvedValue(result)
    const image = new File(['photo contents'], 'photo.webp', { type: 'image/webp' })

    await expect(upload(image)).resolves.toEqual(result)
    expect(post).toHaveBeenCalledWith(path, expect.any(FormData), {
      headers: { 'Content-Type': 'multipart/form-data' },
    })
    const [, form] = post.mock.calls[0]
    expect(form).toBeInstanceOf(FormData)
    if (form instanceof FormData) expect(form.get('image')).toBe(image)
  })

  it('addresses the same dimension value when adding and removing its image', async () => {
    const dimension = { id: 'dimension-image-1', dim_key: 'Color', dim_value: 'Red', photo_url: '/media/red.webp' }
    let deleteBody: unknown
    const post = vi.spyOn(apiHttp, 'post').mockResolvedValue(dimension)
    server.use(http.delete(`${baseUrl}/product/product-1/dimension-image/`, async ({ request }) => {
      deleteBody = await request.json()
      return new HttpResponse(null, { status: 204 })
    }))

    const image = new File(['red photo'], 'red.webp', { type: 'image/webp' })
    await expect(uploadDimensionImage('product-1', 'Color', 'Red', image)).resolves.toEqual(dimension)
    expect(post).toHaveBeenCalledWith('/product/product-1/dimension-image/', expect.any(FormData), {
      headers: { 'Content-Type': 'multipart/form-data' },
    })
    const [, form] = post.mock.calls[0]
    expect(form).toBeInstanceOf(FormData)
    if (form instanceof FormData) {
      expect(form.get('dim_key')).toBe('Color')
      expect(form.get('dim_value')).toBe('Red')
      expect(form.get('photo')).toBe(image)
    }

    await deleteDimensionImage('product-1', 'Color', 'Red')
    expect(deleteBody).toEqual({ dim_key: 'Color', dim_value: 'Red' })
  })
})
