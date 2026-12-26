/**
 * renderHook tests for useProductEdit.
 * Seam: the hook's public interface (state + action handlers).
 */
import { renderHook, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { vi, it, expect, describe, beforeEach } from 'vitest'
import React from 'react'
import { useProductEdit } from '../../../hooks/inventory/useProductEdit'
import { toast } from '../../../lib/toast'
import { idleMutation, querySuccess } from '../../../test/queryHookFixtures'
import type { Product } from '../../../types/inventory'

vi.mock('../../../hooks/api/inventory', () => ({
  useProduct: vi.fn(() => ({ data: undefined, isLoading: false })),
  useCategories: vi.fn(() => ({ data: undefined, isLoading: false })),
  useCreateProduct: vi.fn(() => ({ mutateAsync: vi.fn().mockResolvedValue({ id: 'new-id' }), isPending: false })),
  useUpdateProduct: vi.fn(() => ({ mutateAsync: vi.fn().mockResolvedValue({}), isPending: false })),
  useSaveVariants: vi.fn(() => ({ mutateAsync: vi.fn().mockResolvedValue({}), isPending: false })),
  useSaveAnyVariants: vi.fn(() => ({ mutateAsync: vi.fn().mockResolvedValue({}), isPending: false })),
  useUploadAnyVariantPhoto: vi.fn(() => ({ mutateAsync: vi.fn().mockResolvedValue({}), isPending: false })),
  useUploadDimensionImage: vi.fn(() => ({ mutateAsync: vi.fn().mockResolvedValue({ photo_url: 'http://x.com/img.jpg' }), isPending: false })),
  useDeleteDimensionImage: vi.fn(() => ({ mutateAsync: vi.fn().mockResolvedValue({}), isPending: false })),
  useProductSuppliers: vi.fn(() => ({ data: undefined, isLoading: false })),
  useCreateProductSupplier: vi.fn(() => ({ mutateAsync: vi.fn().mockResolvedValue({}), isPending: false })),
  useDeleteProductSupplier: vi.fn(() => ({ mutate: vi.fn(), isPending: false })),
  useSuppliers: vi.fn(() => ({ data: undefined, isLoading: false })),
}))

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom')
  return { ...actual, useParams: vi.fn(() => ({})), useNavigate: vi.fn(() => vi.fn()) }
})

vi.mock('../../../lib/toast', () => ({
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

import { useParams } from 'react-router-dom'
import {
  useProduct, useCategories, useCreateProduct, useUpdateProduct,
  useSaveVariants, useSaveAnyVariants, useProductSuppliers,
  useCreateProductSupplier, useDeleteProductSupplier, useSuppliers,
  useUploadDimensionImage, useDeleteDimensionImage,
} from '../../../hooks/api/inventory'

function makeQc() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } })
}

function wrapper({ children }: { children: React.ReactNode }) {
  return React.createElement(
    QueryClientProvider,
    { client: makeQc() },
    React.createElement(MemoryRouter, null, children),
  )
}

function hookResult(data: unknown) {
  return { data, isLoading: false } as never
}

function mutationMock(overrides?: Record<string, unknown>) {
  return { mutateAsync: vi.fn().mockResolvedValue({}), isPending: false, ...overrides } as never
}

const baseProduct: Product = {
  business_entity: null,
  mirror_of: null,
  mirrors: [],
  id: '123', company: 'c1', category: 'cat1', category_id: 'cat1', category_name: 'Category 1',
  name: 'Test Product', sku_code: 'TST', description: 'A test product description',
  total_qty: 0, total_cogs: 0, length: 0, width: 0, height: 0, weight: 0,
  is_active: true, master_category_key: null, photos: [], variants: [],
  variant_options: {}, dim1_key: '', dim2_key: '', dim1_options: [], dim2_options: [],
  dimension_images: [], cdate: '', udate: '',
}

const mockCategories = {
  results: [{ id: 'cat1', name: 'Category 1', company: 'c1', category_code: 'C1', description: '', is_active: true, cdate: '', udate: '' }],
  count: 1, next: null, previous: null,
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(useProductSuppliers).mockReturnValue(hookResult(undefined))
  vi.mocked(useCreateProductSupplier).mockReturnValue(mutationMock())
  vi.mocked(useDeleteProductSupplier).mockReturnValue(mutationMock())
  vi.mocked(useSuppliers).mockReturnValue(hookResult(undefined))
})

describe('initial state', () => {
  it('isEditing is false when no :id param', () => {
    vi.mocked(useParams).mockReturnValue({})
    vi.mocked(useProduct).mockReturnValue(hookResult(undefined))
    vi.mocked(useCategories).mockReturnValue(hookResult(mockCategories))
    vi.mocked(useCreateProduct).mockReturnValue(mutationMock())
    vi.mocked(useUpdateProduct).mockReturnValue(mutationMock())
    vi.mocked(useSaveVariants).mockReturnValue(mutationMock())

    const { result } = renderHook(() => useProductEdit(), { wrapper })
    expect(result.current.isEditing).toBe(false)
  })

  it('isEditing is true when :id param present', () => {
    vi.mocked(useParams).mockReturnValue({ id: '123' })
    vi.mocked(useProduct).mockReturnValue(hookResult(baseProduct))
    vi.mocked(useCategories).mockReturnValue(hookResult(mockCategories))
    vi.mocked(useCreateProduct).mockReturnValue(mutationMock())
    vi.mocked(useUpdateProduct).mockReturnValue(mutationMock())
    vi.mocked(useSaveVariants).mockReturnValue(mutationMock())

    const { result } = renderHook(() => useProductEdit(), { wrapper })
    expect(result.current.isEditing).toBe(true)
  })

  it('isSaving starts false', () => {
    vi.mocked(useParams).mockReturnValue({})
    vi.mocked(useProduct).mockReturnValue(hookResult(undefined))
    vi.mocked(useCategories).mockReturnValue(hookResult(mockCategories))
    vi.mocked(useCreateProduct).mockReturnValue(mutationMock())
    vi.mocked(useUpdateProduct).mockReturnValue(mutationMock())
    vi.mocked(useSaveVariants).mockReturnValue(mutationMock())

    const { result } = renderHook(() => useProductEdit(), { wrapper })
    expect(result.current.isSaving).toBe(false)
  })

  it('rows starts empty in create mode', () => {
    vi.mocked(useParams).mockReturnValue({})
    vi.mocked(useProduct).mockReturnValue(hookResult(undefined))
    vi.mocked(useCategories).mockReturnValue(hookResult(mockCategories))
    vi.mocked(useCreateProduct).mockReturnValue(mutationMock())
    vi.mocked(useUpdateProduct).mockReturnValue(mutationMock())
    vi.mocked(useSaveVariants).mockReturnValue(mutationMock())

    const { result } = renderHook(() => useProductEdit(), { wrapper })
    expect(result.current.rows).toHaveLength(0)
  })
})

describe('dimension state', () => {
  it('handleAddVariasi slot 1 shows dim1 controls', () => {
    vi.mocked(useParams).mockReturnValue({})
    vi.mocked(useProduct).mockReturnValue(hookResult(undefined))
    vi.mocked(useCategories).mockReturnValue(hookResult(mockCategories))
    vi.mocked(useCreateProduct).mockReturnValue(mutationMock())
    vi.mocked(useUpdateProduct).mockReturnValue(mutationMock())
    vi.mocked(useSaveVariants).mockReturnValue(mutationMock())

    const { result } = renderHook(() => useProductEdit(), { wrapper })
    expect(result.current.showDim1).toBe(false)
    act(() => { result.current.handleAddVariasi(1) })
    expect(result.current.showDim1).toBe(true)
  })

  it('handleAddVariasi slot 2 shows dim2 controls', () => {
    vi.mocked(useParams).mockReturnValue({})
    vi.mocked(useProduct).mockReturnValue(hookResult(undefined))
    vi.mocked(useCategories).mockReturnValue(hookResult(mockCategories))
    vi.mocked(useCreateProduct).mockReturnValue(mutationMock())
    vi.mocked(useUpdateProduct).mockReturnValue(mutationMock())
    vi.mocked(useSaveVariants).mockReturnValue(mutationMock())

    const { result } = renderHook(() => useProductEdit(), { wrapper })
    act(() => { result.current.handleAddVariasi(2) })
    expect(result.current.showDim2).toBe(true)
  })

  it('handleRemoveDim1 sets removeDimConfirm to 1', () => {
    vi.mocked(useParams).mockReturnValue({})
    vi.mocked(useProduct).mockReturnValue(hookResult(undefined))
    vi.mocked(useCategories).mockReturnValue(hookResult(mockCategories))
    vi.mocked(useCreateProduct).mockReturnValue(mutationMock())
    vi.mocked(useUpdateProduct).mockReturnValue(mutationMock())
    vi.mocked(useSaveVariants).mockReturnValue(mutationMock())

    const { result } = renderHook(() => useProductEdit(), { wrapper })
    act(() => { result.current.handleRemoveDim1() })
    expect(result.current.removeDimConfirm).toBe(1)
  })

  it('confirmRemoveDim(1) clears both dim states', () => {
    vi.mocked(useParams).mockReturnValue({})
    vi.mocked(useProduct).mockReturnValue(hookResult(undefined))
    vi.mocked(useCategories).mockReturnValue(hookResult(mockCategories))
    vi.mocked(useCreateProduct).mockReturnValue(mutationMock())
    vi.mocked(useUpdateProduct).mockReturnValue(mutationMock())
    vi.mocked(useSaveVariants).mockReturnValue(mutationMock())

    const { result } = renderHook(() => useProductEdit(), { wrapper })
    act(() => {
      result.current.handleAddVariasi(1)
      result.current.setDim1Key('Warna')
    })
    act(() => { result.current.handleRemoveDim1() })
    act(() => { result.current.confirmRemoveDim() })
    expect(result.current.showDim1).toBe(false)
    expect(result.current.dim1Key).toBe('')
    expect(result.current.removeDimConfirm).toBeNull()
  })
})

describe('handleDim1OptionsChange', () => {
  it('shows error toast when removing an option with stock', () => {
    const productWithStock = {
      ...baseProduct,
      dim1_key: 'Warna',
      dim1_options: ['Merah'],
      variants: [{
        id: 'var-1', name: 'Merah', sku_variant_code: 'TST-RED', base_price: 10000,
        variant_values: { Warna: 'Merah' }, is_active: true,
        total_incoming_qty: 5, total_available_qty: 5,
        product: '123', product_name: 'Test', company: 'c1',
        sku: 'TST', cdate: '', udate: '',
        product_supplier_link: null, product_photo_url: null, photo_url: null,
      }],
    }
    vi.mocked(useParams).mockReturnValue({ id: '123' })
    vi.mocked(useProduct).mockReturnValue(hookResult(productWithStock))
    vi.mocked(useCategories).mockReturnValue(hookResult(mockCategories))
    vi.mocked(useCreateProduct).mockReturnValue(mutationMock())
    vi.mocked(useUpdateProduct).mockReturnValue(mutationMock())
    vi.mocked(useSaveVariants).mockReturnValue(mutationMock())

    const { result } = renderHook(() => useProductEdit(), { wrapper })
    // Wait for product to initialize rows
    act(() => {
      // Simulate removing the option with stock
      result.current.handleDim1OptionsChange([])
    })
    expect(toast.error).toHaveBeenCalledWith('Tidak dapat menghapus opsi: ada varian dengan stok')
  })
})

describe('handleBulkFillPrice', () => {
  it('sets base_price on all non-removed rows', () => {
    const productWithVariants = {
      ...baseProduct,
      dim1_key: 'Warna',
      dim1_options: ['Merah', 'Biru'],
      variants: [
        { id: 'v1', name: 'Merah', sku_variant_code: 'R', base_price: 0, variant_values: { Warna: 'Merah' }, is_active: true, total_incoming_qty: 0, total_available_qty: 0, product: '123', product_name: 'T', company: 'c1', sku: 'T', cdate: '', udate: '', product_supplier_link: null, product_photo_url: null, photo_url: null },
        { id: 'v2', name: 'Biru', sku_variant_code: 'B', base_price: 0, variant_values: { Warna: 'Biru' }, is_active: true, total_incoming_qty: 0, total_available_qty: 0, product: '123', product_name: 'T', company: 'c1', sku: 'T', cdate: '', udate: '', product_supplier_link: null, product_photo_url: null, photo_url: null },
      ],
    }
    vi.mocked(useParams).mockReturnValue({ id: '123' })
    vi.mocked(useProduct).mockReturnValue(hookResult(productWithVariants))
    vi.mocked(useCategories).mockReturnValue(hookResult(mockCategories))
    vi.mocked(useCreateProduct).mockReturnValue(mutationMock())
    vi.mocked(useUpdateProduct).mockReturnValue(mutationMock())
    vi.mocked(useSaveVariants).mockReturnValue(mutationMock())

    const { result } = renderHook(() => useProductEdit(), { wrapper })
    act(() => { result.current.handleBulkFillPrice(50000) })
    expect(result.current.rows.every(r => r.base_price === 50000)).toBe(true)
  })
})

describe('create mode vs edit mode', () => {
  it('in create mode without variations: calls createMutation only on submit', async () => {
    const createMutateAsync = vi.fn().mockResolvedValue({ id: 'new-id' })
    const saveAnyMutateAsync = vi.fn().mockResolvedValue({})
    vi.mocked(useParams).mockReturnValue({})
    vi.mocked(useProduct).mockReturnValue(hookResult(undefined))
    vi.mocked(useCategories).mockReturnValue(hookResult(mockCategories))
    vi.mocked(useCreateProduct).mockReturnValue(mutationMock({ mutateAsync: createMutateAsync }))
    vi.mocked(useUpdateProduct).mockReturnValue(mutationMock())
    vi.mocked(useSaveVariants).mockReturnValue(mutationMock())
    vi.mocked(useSaveAnyVariants).mockReturnValue(mutationMock({ mutateAsync: saveAnyMutateAsync }))

    const { result } = renderHook(() => useProductEdit(), { wrapper })
    await act(async () => {
      await result.current.onSubmit({
        name: 'New Product',
        category: 'cat1',
        description: 'This is at least 25 chars long description text',
      })
    })
    expect(createMutateAsync).toHaveBeenCalled()
    expect(saveAnyMutateAsync).not.toHaveBeenCalled()
  })

  it('in edit mode: calls updateMutation then saveMutation on submit', async () => {
    const updateMutateAsync = vi.fn().mockResolvedValue({ id: '123' })
    const saveMutateAsync = vi.fn().mockResolvedValue({})
    vi.mocked(useParams).mockReturnValue({ id: '123' })
    vi.mocked(useProduct).mockReturnValue(hookResult(baseProduct))
    vi.mocked(useCategories).mockReturnValue(hookResult(mockCategories))
    vi.mocked(useCreateProduct).mockReturnValue(mutationMock())
    vi.mocked(useUpdateProduct).mockReturnValue(mutationMock({ mutateAsync: updateMutateAsync }))
    vi.mocked(useSaveVariants).mockReturnValue(mutationMock({ mutateAsync: saveMutateAsync }))

    const { result } = renderHook(() => useProductEdit(), { wrapper })
    await act(async () => {
      await result.current.onSubmit({
        name: 'Updated Product',
        category: 'cat1',
        description: 'This is at least 25 chars long description text',
      })
    })
    expect(updateMutateAsync).toHaveBeenCalled()
    expect(saveMutateAsync).toHaveBeenCalled()
  })

  it('shows error toast when same dim key used for dim1 and dim2', async () => {
    vi.mocked(useParams).mockReturnValue({})
    vi.mocked(useProduct).mockReturnValue(hookResult(undefined))
    vi.mocked(useCategories).mockReturnValue(hookResult(mockCategories))
    vi.mocked(useCreateProduct).mockReturnValue(mutationMock())
    vi.mocked(useUpdateProduct).mockReturnValue(mutationMock())
    vi.mocked(useSaveVariants).mockReturnValue(mutationMock())

    const { result } = renderHook(() => useProductEdit(), { wrapper })
    act(() => {
      result.current.handleAddVariasi(1)
      result.current.handleAddVariasi(2)
      result.current.setDim1Key('Warna')
      result.current.setDim2Key('Warna')
    })
    // Use internal state: set showDim1/showDim2 flags
    act(() => {
      // Directly trigger validation by calling onSubmit
    })
    await act(async () => {
      await result.current.onSubmit({ name: 'P', category: 'cat1', description: 'At least 25 chars here for test ok' })
    })
    expect(toast.error).toHaveBeenCalledWith('Variasi 1 dan Variasi 2 tidak boleh memiliki nama yang sama')
  })
})

describe('editing a product with two dimensions', () => {
  const redCover = { dim_key: 'Color', dim_value: 'Red', photo_url: '/red.png' }
  const updated = vi.fn<ReturnType<typeof useUpdateProduct>['mutateAsync']>()
  const savedVariants = vi.fn<ReturnType<typeof useSaveVariants>['mutateAsync']>()
  const uploaded = vi.fn<ReturnType<typeof useUploadDimensionImage>['mutateAsync']>()
  const deleted = vi.fn<ReturnType<typeof useDeleteDimensionImage>['mutateAsync']>()
  const values = { name: 'Updated shirt', category: 'cat1', description: 'A description for the updated shirt.' }

  beforeEach(() => {
    vi.mocked(useParams).mockReturnValue({ id: '123' })
    vi.mocked(useProduct).mockReturnValue(querySuccess({
      ...baseProduct,
      dim1_key: 'Color', dim1_options: ['Red'],
      dim2_key: 'Size', dim2_options: ['Small'],
      dimension_images: [redCover],
      specifications: { Material: 'Cotton', Merek: 'Old brand' },
      variants: [{
        id: 'var-1', product: baseProduct.id, product_name: baseProduct.name, company: baseProduct.company,
        name: 'Red Small', sku: baseProduct.sku_code, sku_variant_code: 'RED-S', base_price: 30000,
        product_supplier_link: null, product_photo_url: null, photo_url: null,
        total_available_qty: 0, total_incoming_qty: 0, is_active: true, cdate: '', udate: '',
        variant_values: { Color: 'Red', Size: 'Small' },
      }],
    }))
    vi.mocked(useCategories).mockReturnValue(querySuccess(mockCategories))
    updated.mockReset().mockResolvedValue({ id: '123' })
    savedVariants.mockReset().mockResolvedValue({
      product_id: '123', created: 0, updated: 1, deactivated: [], kept_with_stock: [],
    })
    uploaded.mockReset().mockResolvedValue({ ...redCover, id: 'new-red', photo_url: '/new-red.png' })
    deleted.mockReset().mockResolvedValue(undefined)
    vi.mocked(useUpdateProduct).mockReturnValue(idleMutation({ mutateAsync: updated }))
    vi.mocked(useSaveVariants).mockReturnValue(idleMutation({ mutateAsync: savedVariants }))
    vi.mocked(useUploadDimensionImage).mockReturnValue(idleMutation({ mutateAsync: uploaded }))
    vi.mocked(useDeleteDimensionImage).mockReturnValue(idleMutation({ mutateAsync: deleted }))
  })

  it('keeps active combinations and their prices when a size is replaced and a color is added', async () => {
    const { result } = renderHook(() => useProductEdit(), { wrapper })
    act(() => result.current.handleDim2OptionsChange(['Large']))
    act(() => result.current.handleDim1OptionsChange(['Red', 'Blue']))
    const blueRow = result.current.rows.findIndex(row => row.variantValues.Color === 'Blue')
    act(() => result.current.handleRowChange(blueRow, 'base_price', 45000))
    act(() => result.current.setBrand('New brand'))
    await act(async () => result.current.onSubmit({ ...values, is_active: false, weight: 150 }))

    expect(updated).toHaveBeenCalledWith({
      id: '123',
      data: {
        ...values, is_active: false, weight: 150, height: 0, width: 0, length: 0,
        specifications: { Material: 'Cotton', Merek: 'New brand' },
        dim1_key: 'Color', dim1_options: ['Red', 'Blue'], dim2_key: 'Size', dim2_options: ['Large'],
      },
    })
    expect(savedVariants).toHaveBeenCalledWith({
      variant_options: { Color: ['Red', 'Blue'], Size: ['Large'] },
      variants: [
        { variant_values: { Color: 'Red', Size: 'Large' }, sku_variant_code: 'TST-RED-LARGE', base_price: 0 },
        { variant_values: { Color: 'Blue', Size: 'Large' }, sku_variant_code: 'TST-BLUE-LARGE', base_price: 45000 },
      ],
    })
    expect(toast.warning).toHaveBeenCalledWith('Struktur variasi berubah — listing Shopee mungkin perlu disinkronkan ulang')
  })

  it('defers deletion of the old primary dimension image until the swapped options are saved', async () => {
    const { result } = renderHook(() => useProductEdit(), { wrapper })
    expect(result.current.dimensionImages).toEqual([redCover])
    act(() => result.current.handleSwapConfirmed())
    expect(result.current.dimensionImages).toEqual([])
    expect(deleted).not.toHaveBeenCalled()
    await act(async () => result.current.onSubmit(values))

    expect(deleted).toHaveBeenCalledWith({ dimKey: 'Color', dimValue: 'Red' })
    expect(updated).toHaveBeenCalledWith({
      id: '123', data: expect.objectContaining({ dim1_key: 'Size', dim2_key: 'Color' }),
    })
    expect(toast.success).toHaveBeenCalledWith('Product saved')
  })

  it('preserves an existing image on upload and delete errors and shows a successful replacement', async () => {
    uploaded.mockRejectedValueOnce({ status: 413, message: 'Image is too large.' })
    deleted.mockRejectedValueOnce({ status: 409, message: 'Image is in use.' })
    const { result } = renderHook(() => useProductEdit(), { wrapper })
    const file = new File(['pixels'], 'red.png', { type: 'image/png' })
    await act(async () => result.current.handleDimensionImageUpload('Color', 'Red', file))
    expect(result.current.dimensionImages).toEqual([redCover])
    expect(toast.error).toHaveBeenCalledWith('Gagal mengupload foto variasi')

    await act(async () => result.current.handleDimensionImageUpload('Color', 'Red', file))
    expect(result.current.dimensionImages).toEqual([{ ...redCover, photo_url: '/new-red.png' }])
    await act(async () => result.current.handleDimensionImageDelete('Color', 'Red'))
    expect(result.current.dimensionImages).toHaveLength(1)
    expect(toast.error).toHaveBeenCalledWith('Gagal menghapus foto variasi')

    await act(async () => result.current.handleDimensionImageDelete('Color', 'Red'))
    expect(result.current.dimensionImages).toEqual([])
  })

  it('allows a retry when product details save and variants are rejected', async () => {
    savedVariants.mockRejectedValueOnce({ status: 400, message: 'Variant SKU already in use.' })
    const { result } = renderHook(() => useProductEdit(), { wrapper })
    await act(async () => result.current.onSubmit(values))

    expect(toast.error).toHaveBeenCalledWith('Info produk tersimpan. Gagal menyimpan varian — Variant SKU already in use.')
    expect(toast.success).not.toHaveBeenCalled()
    expect(result.current.isSaving).toBe(false)
    expect(result.current.rows[0]).toMatchObject({ id: 'var-1', sku_variant_code: 'RED-S' })

    await act(async () => result.current.onSubmit(values))
    expect(toast.success).toHaveBeenCalledWith('Product saved')
  })
})

describe('adding Variasi 2 to existing Variasi 1 rows', () => {
  beforeEach(() => {
    vi.mocked(useParams).mockReturnValue({})
    vi.mocked(useProduct).mockReturnValue(hookResult(undefined))
    vi.mocked(useCategories).mockReturnValue(hookResult(mockCategories))
    vi.mocked(useCreateProduct).mockReturnValue(mutationMock())
    vi.mocked(useUpdateProduct).mockReturnValue(mutationMock())
    vi.mocked(useSaveVariants).mockReturnValue(mutationMock())
    vi.mocked(useUploadDimensionImage).mockReturnValue(mutationMock())
    vi.mocked(useDeleteDimensionImage).mockReturnValue(mutationMock())
  })

  function startWithColors() {
    const hook = renderHook(() => useProductEdit(), { wrapper })
    act(() => hook.result.current.setDim1Key('Warna'))
    act(() => hook.result.current.handleDim1OptionsChange(['Red', 'Blue']))
    act(() => hook.result.current.setDim2Key('Ukuran'))
    return hook
  }
  const active = (rows: ReturnType<typeof useProductEdit>['rows']) => rows.filter(r => !r.removed)

  it('replaces the rows that have no second value', () => {
    const { result } = startWithColors()
    act(() => result.current.handleDim2OptionsChange(['S', 'M']))
    expect(active(result.current.rows)).toHaveLength(4)
    expect(active(result.current.rows).every(r => r.variantValues.Ukuran)).toBe(true)
  })

  it('brings the rows back when every Variasi 2 option is removed', () => {
    const { result } = startWithColors()
    act(() => result.current.handleRowChange(0, 'base_price', 45000))
    act(() => result.current.handleDim2OptionsChange(['S', 'M']))
    act(() => result.current.handleDim2OptionsChange([]))
    expect(active(result.current.rows).map(r => r.variantValues)).toEqual([{ Warna: 'Red' }, { Warna: 'Blue' }])
    expect(active(result.current.rows)[0].base_price).toBe(45000)
  })

  it('brings the rows back when Variasi 2 is removed', () => {
    const { result } = startWithColors()
    act(() => result.current.handleDim2OptionsChange(['S']))
    act(() => result.current.handleRemoveDim2())
    act(() => result.current.confirmRemoveDim())
    expect(active(result.current.rows).map(r => r.variantValues)).toEqual([{ Warna: 'Red' }, { Warna: 'Blue' }])
  })

  it('does not restore a row twice after its option was removed and added again', () => {
    const { result } = startWithColors()
    act(() => result.current.handleDim2OptionsChange(['S']))
    act(() => result.current.handleDim1OptionsChange(['Blue']))
    act(() => result.current.handleDim2OptionsChange([]))
    act(() => result.current.handleDim1OptionsChange(['Blue', 'Red']))
    act(() => result.current.handleDim2OptionsChange(['S']))
    act(() => result.current.handleDim2OptionsChange([]))
    expect(active(result.current.rows).map(r => r.variantValues.Warna).sort()).toEqual(['Blue', 'Red'])
  })

  it('keeps a row that has stock', () => {
    vi.mocked(useParams).mockReturnValue({ id: '123' })
    vi.mocked(useProduct).mockReturnValue(querySuccess({
      ...baseProduct, dim1_key: 'Warna', dim1_options: ['Red'],
      variants: [{
        id: 'var-1', product: '123', product_name: 'T', company: 'c1', name: 'Red', sku: 'TST',
        sku_variant_code: 'TST-RED', base_price: 1000, variant_values: { Warna: 'Red' }, is_active: true,
        total_available_qty: 3, total_incoming_qty: 0, cdate: '', udate: '',
        product_supplier_link: null, product_photo_url: null, photo_url: null,
      }],
    }))
    const { result } = renderHook(() => useProductEdit(), { wrapper })
    act(() => result.current.setDim2Key('Ukuran'))
    act(() => result.current.handleDim2OptionsChange(['S']))
    expect(active(result.current.rows).map(r => r.sku_variant_code)).toEqual(['TST-RED', 'TST-RED-S'])
  })

  it.each([
    ['UITEST0153-031', 'UITEST0153-031-GREEN'],
    ['', 'C1-GREEN'],
  ])('suggests a SKU for product code "%s"', (sku_code, expected) => {
    vi.mocked(useParams).mockReturnValue({ id: '123' })
    vi.mocked(useProduct).mockReturnValue(querySuccess({ ...baseProduct, sku_code, dim1_key: 'Warna' }))
    const { result } = renderHook(() => useProductEdit(), { wrapper })
    act(() => result.current.handleDim1OptionsChange(['Green']))
    expect(result.current.rows[0].sku_variant_code).toBe(expected)
  })
})

describe('price and code of added variants', () => {
  const saveAny = vi.fn()
  beforeEach(() => {
    saveAny.mockReset().mockResolvedValue({})
    vi.mocked(useParams).mockReturnValue({})
    vi.mocked(useProduct).mockReturnValue(hookResult(undefined))
    vi.mocked(useCategories).mockReturnValue(hookResult(mockCategories))
    vi.mocked(useCreateProduct).mockReturnValue(mutationMock({ mutateAsync: vi.fn().mockResolvedValue({ id: 'new-id', sku_code: 'C1-007' }) }))
    vi.mocked(useUpdateProduct).mockReturnValue(mutationMock())
    vi.mocked(useSaveVariants).mockReturnValue(mutationMock())
    vi.mocked(useSaveAnyVariants).mockReturnValue(mutationMock({ mutateAsync: saveAny }))
    vi.mocked(useUploadDimensionImage).mockReturnValue(mutationMock())
    vi.mocked(useDeleteDimensionImage).mockReturnValue(mutationMock())
  })

  function startWithColors() {
    const hook = renderHook(() => useProductEdit(), { wrapper })
    act(() => hook.result.current.form.setValue('category', 'cat1'))
    act(() => hook.result.current.setDim1Key('Warna'))
    act(() => hook.result.current.handleDim1OptionsChange(['Red', 'Blue']))
    return hook
  }
  const prices = (rows: ReturnType<typeof useProductEdit>['rows']) => rows.filter(r => !r.removed).map(r => r.base_price)
  const save = (hook: ReturnType<typeof startWithColors>) =>
    act(() => hook.result.current.onSubmit({ name: 'N', category: 'cat1', description: 'D'.repeat(25) }))
  const savedCodes = () => saveAny.mock.calls[0][0].data.variants.map((v: { sku_variant_code: string }) => v.sku_variant_code)

  it('gives a new option the price all rows share', () => {
    const { result } = startWithColors()
    act(() => result.current.handleBulkFillPrice(45000))
    act(() => result.current.handleDim1OptionsChange(['Red', 'Blue', 'Green']))
    expect(prices(result.current.rows)).toEqual([45000, 45000, 45000])
  })

  it('gives a new option 0 when the prices differ', () => {
    const { result } = startWithColors()
    act(() => result.current.handleRowChange(0, 'base_price', 45000))
    act(() => result.current.handleDim1OptionsChange(['Red', 'Blue', 'Green']))
    expect(prices(result.current.rows)).toEqual([45000, 0, 0])
  })

  it('ignores removed rows when looking for the shared price', () => {
    const { result } = startWithColors()
    act(() => result.current.handleRowChange(0, 'base_price', 45000))
    act(() => result.current.handleRemoveRow(1))
    act(() => result.current.handleDim1OptionsChange(['Red', 'Blue', 'Green']))
    expect(prices(result.current.rows)).toEqual([45000, 45000])
  })

  it('carries the shared price over to the rows of a second dimension', () => {
    const { result } = startWithColors()
    act(() => result.current.handleBulkFillPrice(45000))
    act(() => result.current.setDim2Key('Ukuran'))
    act(() => result.current.handleDim2OptionsChange(['S', 'M']))
    expect(prices(result.current.rows)).toEqual([45000, 45000, 45000, 45000])
  })

  it('puts the new product number into untouched codes and keeps typed ones', async () => {
    const hook = startWithColors()
    act(() => hook.result.current.handleRowChange(1, 'sku_variant_code', 'MINE-BLUE'))
    await save(hook)
    expect(savedCodes()).toEqual(['C1-007-RED', 'MINE-BLUE'])
    expect(saveAny.mock.calls[0][0].data.variants[1]).not.toHaveProperty('skuTyped')
  })

  it('keeps the option part of the code after the dimension is renamed', async () => {
    const hook = startWithColors()
    act(() => hook.result.current.setDim1Key('Color'))
    await save(hook)
    expect(savedCodes()).toEqual(['C1-007-RED', 'C1-007-BLUE'])
  })

  it('never gives an option named Default the code of the server placeholder variant', async () => {
    const hook = startWithColors()
    act(() => hook.result.current.handleDim1OptionsChange(['Default']))
    await save(hook)
    expect(savedCodes()).toEqual(['C1-007-DEFAULT-1'])
  })

  it('keeps a Default code that has a second option', async () => {
    const hook = startWithColors()
    act(() => hook.result.current.handleDim1OptionsChange(['Default']))
    act(() => hook.result.current.setDim2Key('Warna 2'))
    act(() => hook.result.current.handleDim2OptionsChange(['Red']))
    await save(hook)
    expect(savedCodes()).toEqual(['C1-007-DEFAULT-RED'])
  })

  it('keeps the variation order when the second variation is named with a number', async () => {
    const hook = startWithColors()
    act(() => hook.result.current.setDim2Key('2'))
    act(() => hook.result.current.handleDim2OptionsChange(['S']))
    await save(hook)
    expect(savedCodes()).toEqual(['C1-007-RED-S', 'C1-007-BLUE-S'])
  })

  it.each([
    ['first', (vm: ReturnType<typeof useProductEdit>) => vm.setDim1Key('Color')],
    ['second', (vm: ReturnType<typeof useProductEdit>) => vm.setDim2Key('Size')],
  ])('keeps the code order when only the %s of two variations is renamed', async (_which, rename) => {
    const hook = startWithColors()
    act(() => hook.result.current.setDim2Key('Ukuran'))
    act(() => hook.result.current.handleDim2OptionsChange(['S']))
    act(() => rename(hook.result.current))
    await save(hook)
    expect(savedCodes()).toEqual(['C1-007-RED-S', 'C1-007-BLUE-S'])
  })

  it('leaves the codes of an existing product alone', async () => {
    const saveExisting = vi.fn().mockResolvedValue({})
    vi.mocked(useParams).mockReturnValue({ id: '123' })
    vi.mocked(useProduct).mockReturnValue(querySuccess({ ...baseProduct, dim1_key: 'Warna' }))
    vi.mocked(useSaveVariants).mockReturnValue(mutationMock({ mutateAsync: saveExisting }))
    const hook = renderHook(() => useProductEdit(), { wrapper })
    act(() => hook.result.current.handleDim1OptionsChange(['Red']))
    act(() => hook.result.current.handleRowChange(0, 'sku_variant_code', 'OLD-CODE'))
    act(() => hook.result.current.handleDim1OptionsChange(['Red', 'Blue']))
    await save(hook)
    expect(saveExisting.mock.calls[0][0].variants.map((v: { sku_variant_code: string }) => v.sku_variant_code)).toEqual(['OLD-CODE', 'TST-BLUE'])
  })
})
