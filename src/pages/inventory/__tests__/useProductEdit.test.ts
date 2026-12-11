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

const navigate = vi.hoisted(() => vi.fn())

vi.mock('../../../hooks/api/inventory', () => ({
  useProduct: vi.fn(() => ({ data: undefined, isLoading: false })),
  useCategories: vi.fn(() => ({ data: undefined, isLoading: false })),
  useCreateProduct: vi.fn(() => ({ mutateAsync: vi.fn().mockResolvedValue({ id: 'new-id' }), isPending: false })),
  useUpdateProduct: vi.fn(() => ({ mutateAsync: vi.fn().mockResolvedValue({}), isPending: false })),
  useSaveVariants: vi.fn(() => ({ mutateAsync: vi.fn().mockResolvedValue({}), isPending: false })),
  useSaveAnyVariants: vi.fn(() => ({ mutateAsync: vi.fn().mockResolvedValue({}), isPending: false })),
  useUploadAnyProductPhoto: vi.fn(() => ({ mutateAsync: vi.fn().mockResolvedValue({}), isPending: false })),
  useUploadAnyVariantPhoto: vi.fn(() => ({ mutateAsync: vi.fn().mockResolvedValue({}), isPending: false })),
  useUploadDimensionImage: vi.fn(() => ({ mutateAsync: vi.fn().mockResolvedValue({ photo_url: 'http://x.com/img.jpg' }), isPending: false })),
  useDeleteDimensionImage: vi.fn(() => ({ mutateAsync: vi.fn().mockResolvedValue({}), isPending: false })),
  useProductSuppliers: vi.fn(() => ({ data: undefined, isLoading: false })),
  useCreateProductSupplier: vi.fn(() => ({ mutateAsync: vi.fn().mockResolvedValue({}), isPending: false })),
  useDeleteProductSupplier: vi.fn(() => ({ mutate: vi.fn(), isPending: false })),
  useSuppliers: vi.fn(() => ({ data: undefined, isLoading: false })),
  useProductBusinessEntities: vi.fn(() => ({ data: undefined, isLoading: false })),
  useAttachBusinessEntity: vi.fn(() => ({ mutate: vi.fn(), isPending: false })),
  useDetachBusinessEntity: vi.fn(() => ({ mutate: vi.fn(), isPending: false })),
  useBusinessEntities: vi.fn(() => ({ data: undefined, isLoading: false })),
}))

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom')
  return { ...actual, useParams: vi.fn(() => ({})), useNavigate: vi.fn(() => navigate) }
})

vi.mock('../../../lib/toast', () => ({
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

import { useParams } from 'react-router-dom'
import {
  useProduct, useCategories, useCreateProduct, useUpdateProduct,
  useSaveVariants, useSaveAnyVariants, useProductSuppliers,
  useCreateProductSupplier, useDeleteProductSupplier, useSuppliers,
  useDeleteDimensionImage, useUploadAnyProductPhoto,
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

const baseProduct = {
  id: '123', company: 'c1', category: 'cat1', category_id: 'cat1', category_name: 'Category 1',
  name: 'Test Product', sku_code: 'TST', description: 'A test product description',
  total_qty: 0, total_cogs: 0, length: 0, width: 0, height: 0, weight: 0,
  is_active: true, master_category_key: null, photos: [], variants: [],
  variant_options: [], dim1_key: '', dim2_key: '', dim1_options: [], dim2_options: [],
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
  it('retries variant save on the created product without uploading its photo twice', async () => {
    const createProduct = vi.fn().mockResolvedValue({ id: 'new-id' })
    const updateProduct = vi.fn().mockResolvedValue({ id: 'new-id' })
    const saveVariants = vi.fn().mockRejectedValueOnce(new Error('Temporary failure')).mockResolvedValue({})
    const photo = { id: 'photo-id', image_url: '/photo.jpg', order: 0, is_primary: true }
    const uploadPhoto = vi.fn().mockResolvedValue(photo)
    const file = new File(['photo'], 'product.jpg', { type: 'image/jpeg' })
    const values = { name: 'New Product', category: 'cat1', description: 'A description with more than 25 characters' }
    vi.mocked(useParams).mockReturnValue({})
    vi.mocked(useProduct).mockReturnValue(hookResult(undefined))
    vi.mocked(useCreateProduct).mockReturnValue(mutationMock({ mutateAsync: createProduct }))
    vi.mocked(useUpdateProduct).mockReturnValue(mutationMock({ mutateAsync: updateProduct }))
    vi.mocked(useSaveAnyVariants).mockReturnValue(mutationMock({ mutateAsync: saveVariants }))
    vi.mocked(useUploadAnyProductPhoto).mockReturnValue(mutationMock({ mutateAsync: uploadPhoto }))

    const { result } = renderHook(() => useProductEdit(), { wrapper })
    act(() => result.current.setPendingFiles([file]))
    await act(() => result.current.onSubmit(values))
    expect(toast.success).not.toHaveBeenCalled()
    expect(navigate).not.toHaveBeenCalled()
    await act(() => result.current.onSubmit({ ...values, name: 'Corrected Product' }))

    expect(createProduct).toHaveBeenCalledTimes(1)
    expect(updateProduct).toHaveBeenCalledWith(expect.objectContaining({
      id: 'new-id', data: expect.objectContaining({ name: 'Corrected Product' }),
    }))
    expect(saveVariants).toHaveBeenCalledTimes(2)
    expect(saveVariants).toHaveBeenNthCalledWith(2, expect.objectContaining({ productId: 'new-id' }))
    expect(uploadPhoto).toHaveBeenCalledExactlyOnceWith({ productId: 'new-id', image: file })
    expect(result.current.photos).toEqual([photo])
    expect(result.current.pendingFiles).toEqual([])
    expect(toast.success).toHaveBeenCalledExactlyOnceWith('Product created')
    expect(navigate).toHaveBeenCalledExactlyOnceWith('/inventory/products/new-id')
  })

  it('retries only the remaining photos in order after an upload fails', async () => {
    const makePhoto = (order: number) => ({ id: `photo-${order}`, image_url: `/photo-${order}.jpg`, order, is_primary: order === 0 })
    const uploadPhoto = vi.fn()
      .mockResolvedValueOnce(makePhoto(0))
      .mockRejectedValueOnce(new Error('Temporary failure'))
      .mockResolvedValueOnce(makePhoto(1))
      .mockResolvedValueOnce(makePhoto(2))
    const files = ['front', 'side', 'back'].map(name => new File(['photo'], `${name}.jpg`, { type: 'image/jpeg' }))
    const values = { name: 'New Product', category: 'cat1', description: 'A description with more than 25 characters' }
    vi.mocked(useParams).mockReturnValue({})
    vi.mocked(useProduct).mockReturnValue(hookResult(undefined))
    vi.mocked(useCreateProduct).mockReturnValue(mutationMock({ mutateAsync: vi.fn().mockResolvedValue({ id: 'new-id' }) }))
    vi.mocked(useSaveAnyVariants).mockReturnValue(mutationMock())
    vi.mocked(useUploadAnyProductPhoto).mockReturnValue(mutationMock({ mutateAsync: uploadPhoto }))

    const { result } = renderHook(() => useProductEdit(), { wrapper })
    act(() => result.current.setPendingFiles(files))
    await act(() => result.current.onSubmit(values))
    expect(result.current.photos).toEqual([makePhoto(0)])
    expect(result.current.pendingFiles).toEqual(files.slice(1))
    expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/side.jpg/))
    expect(toast.success).not.toHaveBeenCalled()

    await act(() => result.current.onSubmit(values))
    expect(uploadPhoto.mock.calls.map(([{ image }]) => image)).toEqual([files[0], files[1], files[1], files[2]])
    expect(result.current.photos).toEqual([makePhoto(0), makePhoto(1), makePhoto(2)])
    expect(result.current.pendingFiles).toEqual([])
    expect(toast.success).toHaveBeenCalledExactlyOnceWith('Product created')
  })

  it('retries a failed dimension deletion and accepts an image already removed by the product update', async () => {
    const deleteImage = vi.fn().mockRejectedValueOnce({ status: 404 }).mockRejectedValueOnce(new Error('Temporary failure')).mockResolvedValue(undefined)
    vi.mocked(useParams).mockReturnValue({ id: '123' })
    vi.mocked(useProduct).mockReturnValue(hookResult({
      ...baseProduct,
      dim1_key: 'Warna',
      dim1_options: ['Merah', 'Biru'],
      dim2_key: 'Ukuran',
      dim2_options: ['S'],
      dimension_images: ['Merah', 'Biru'].map(dim_value => ({ dim_key: 'Warna', dim_value, photo_url: '/photo.jpg' })),
    }))
    vi.mocked(useUpdateProduct).mockReturnValue(mutationMock())
    vi.mocked(useSaveVariants).mockReturnValue(mutationMock())
    vi.mocked(useDeleteDimensionImage).mockReturnValue(mutationMock({ mutateAsync: deleteImage }))
    const values = { name: 'Product', category: 'cat1', description: 'A description with more than 25 characters' }

    const { result } = renderHook(() => useProductEdit(), { wrapper })
    act(() => result.current.handleSwapConfirmed())
    await act(() => result.current.onSubmit(values))
    expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/Biru/))
    expect(toast.success).not.toHaveBeenCalled()

    await act(() => result.current.onSubmit(values))
    expect(deleteImage.mock.calls).toEqual([
      [{ dimKey: 'Warna', dimValue: 'Merah' }],
      [{ dimKey: 'Warna', dimValue: 'Biru' }],
      [{ dimKey: 'Warna', dimValue: 'Biru' }],
    ])
    expect(toast.success).toHaveBeenCalledExactlyOnceWith('Product saved')
  })

  it('in create mode: calls createMutation then saveAnyVariants on submit', async () => {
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
    expect(saveAnyMutateAsync).toHaveBeenCalled()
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
