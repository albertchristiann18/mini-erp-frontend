import { act, renderHook, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import { usePurchaseOrder } from '../../../hooks/api/usePurchasing'
import {
  useColorAbbreviations,
  useDeleteColorAbbreviation,
  useDownloadSourcingPoolTemplate,
  useImportAndAdd,
  usePreviewSourcingPool,
  useResolveSourcingConflicts,
  useUpsertColorAbbreviation,
} from '../../../hooks/purchasing/useSourcingPool'
import { apiBaseUrl, createQueryWrapper, registerBrowserBlobServer } from '../../../test/apiHookTestUtils'
import { server } from '../../../test/mswServer'
import type {
  ColorAbbreviation,
  ImportAndAddRequest,
  ResolveSourcingConflictsRequest,
  SourcingPoolPreviewResult,
} from '../../../types/purchasing'

const { createObjectURL, revokeObjectURL } = registerBrowserBlobServer('sourcing-test-token')
const spreadsheetType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
const row = { row: 2, product_name: 'Travel Bag', variant_name: 'Blue', unit_price: 15 }

describe('sourcing pool requests', () => {
  it('downloads the spreadsheet template under its expected filename', async () => {
    server.use(http.get(`${apiBaseUrl}/sourcing-pool/template/`, () =>
      new HttpResponse('spreadsheet', { headers: { 'Content-Type': spreadsheetType } }),
    ))
    createObjectURL.mockReturnValue('blob:template')
    const downloads: Array<{ name: string; url: string }> = []
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push({ name: this.download, url: this.href })
    })

    try {
      const { result } = renderHook(useDownloadSourcingPoolTemplate, { wrapper: createQueryWrapper() })
      await act(async () => { await result.current.mutateAsync() })

      expect(downloads).toEqual([{ name: 'sourcing_template.xlsx', url: 'blob:template' }])
      expect(createObjectURL).toHaveBeenCalledWith(expect.objectContaining({ type: spreadsheetType }))
      expect(revokeObjectURL).toHaveBeenCalledWith('blob:template')
    } finally {
      click.mockRestore()
    }
  })

  it('returns both valid rows and row-specific errors from a spreadsheet preview', async () => {
    const preview: SourcingPoolPreviewResult = {
      valid: [row],
      errors: [{ row: 3, message: 'Unit price is required.' }],
      missing_colors: [],
      missing_product_names: [],
      dim_mismatches: [],
    }
    let body = ''
    server.use(http.post(`${apiBaseUrl}/sourcing-pool/preview/`, async ({ request }) => {
      body = await request.text()
      return HttpResponse.json(preview)
    }))

    const file = new File(['spreadsheet'], 'sourcing.xlsx', { type: spreadsheetType })
    const { result } = renderHook(usePreviewSourcingPool, { wrapper: createQueryWrapper() })
    await act(async () => {
      expect(await result.current.mutateAsync(file)).toEqual(preview)
    })
    expect(body).toContain('name="file"')
  })

  it('refreshes the shared color list after saving and deleting an abbreviation', async () => {
    const color = { id: 'color-1', color_name: 'Blue', abbreviation: 'BL' }
    let colors: ColorAbbreviation[] = []
    const requests: unknown[] = []
    const endpoint = `${apiBaseUrl}/sourcing-pool/color-abbreviations/`
    server.use(
      http.get(endpoint, () => HttpResponse.json(colors)),
      http.post(endpoint, async ({ request }) => {
        requests.push(await request.json())
        colors = [color]
        return HttpResponse.json(color, { status: 201 })
      }),
      http.delete(endpoint, async ({ request }) => {
        requests.push(await request.json())
        colors = []
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const { result } = renderHook(() => ({
      colors: useColorAbbreviations(),
      save: useUpsertColorAbbreviation(),
      remove: useDeleteColorAbbreviation(),
    }), { wrapper: createQueryWrapper() })

    await waitFor(() => expect(result.current.colors.data).toEqual([]))
    await act(async () => {
      await result.current.save.mutateAsync({ color_name: 'Blue', abbreviation: 'BL' })
    })
    await waitFor(() => expect(result.current.colors.data).toEqual([color]))
    await act(async () => {
      await result.current.remove.mutateAsync('Blue')
    })
    await waitFor(() => expect(result.current.colors.data).toEqual([]))
    expect(requests).toEqual([{ color_name: 'Blue', abbreviation: 'BL' }, { color_name: 'Blue' }])
  })

  it('reloads the selected purchase order after importing and resolving a conflicting SKU', async () => {
    const item = { item_id: 'item-1', po_detail_id: 'line-1', product_name: 'Travel Bag', variant_name: 'Blue' }
    const conflict = {
      row_key: 'row-2', row, variant_code: 'BL', sku_code: 'BAG-BL',
      existing_product_id: 'bag-1', existing_product_name: 'Travel Bag',
    }
    let totalQty = 2
    const requests: unknown[] = []
    server.use(
      http.get(`${apiBaseUrl}/purchase-order/po-3/`, () =>
        HttpResponse.json({ id: 'po-3', total_ordered_qty: totalQty }),
      ),
      http.post(`${apiBaseUrl}/purchase-order/po-3/import-and-add/`, async ({ request }) => {
        requests.push(await request.json())
        totalQty = 3
        return HttpResponse.json({ added: [item], skipped: [], sku_conflicts: [conflict] })
      }),
      http.post(`${apiBaseUrl}/purchase-order/po-3/resolve-sourcing-conflicts/`, async ({ request }) => {
        requests.push(await request.json())
        totalQty = 4
        return HttpResponse.json({ added: [item], skipped: [] })
      }),
    )
    const { result } = renderHook(() => ({
      order: usePurchaseOrder('po-3'),
      importRows: useImportAndAdd(),
      resolve: useResolveSourcingConflicts(),
    }), { wrapper: createQueryWrapper() })
    const importRequest: ImportAndAddRequest = { supplier_id: 'supplier-7', rows: [row], dim_mismatch_resolutions: {} }
    const resolution: ResolveSourcingConflictsRequest = {
      resolutions: [{ row, action: 'add_to_existing', product_id: 'bag-1' }],
    }

    await waitFor(() => expect(result.current.order.data?.total_ordered_qty).toBe(2))
    await act(async () => {
      const imported = await result.current.importRows.mutateAsync({ poId: 'po-3', data: importRequest })
      expect(imported.sku_conflicts).toEqual([conflict])
    })
    await waitFor(() => expect(result.current.order.data?.total_ordered_qty).toBe(3))
    await act(async () => {
      const resolved = await result.current.resolve.mutateAsync({ poId: 'po-3', data: resolution })
      expect(resolved.added).toEqual([item])
    })
    await waitFor(() => expect(result.current.order.data?.total_ordered_qty).toBe(4))
    expect(requests).toEqual([importRequest, resolution])
  })
})
