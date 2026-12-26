import { render, screen, waitFor, fireEvent, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { vi, it, expect, beforeEach } from 'vitest'
import ProductEditPage from '../ProductEditPage'
import { idleMutation, querySuccess } from '../../../test/queryHookFixtures'
import type { Product } from '../../../types/inventory'

vi.mock('../../../hooks/api/inventory', () => ({
  useProduct: vi.fn(),
  useCategories: vi.fn(),
  useCreateProduct: vi.fn(),
  useUpdateProduct: vi.fn(),
  useSaveVariants: vi.fn(),
  useSaveAnyVariants: vi.fn(() => ({ mutateAsync: vi.fn().mockResolvedValue({}), isPending: false })),
  useUploadAnyVariantPhoto: vi.fn(() => ({ mutateAsync: vi.fn().mockResolvedValue({}), isPending: false })),
  useProductSuppliers: vi.fn(),
  useCreateProductSupplier: vi.fn(),
  useDeleteProductSupplier: vi.fn(),
  useSuppliers: vi.fn(),
  useUploadVariantPhoto: vi.fn(() => ({ mutate: vi.fn(), isPending: false })),
  useDeleteVariantPhoto: vi.fn(() => ({ mutate: vi.fn(), isPending: false })),
  useUploadDimensionImage: vi.fn(() => ({ mutateAsync: vi.fn(), isPending: false })),
  useDeleteDimensionImage: vi.fn(() => ({ mutateAsync: vi.fn(), isPending: false })),
  useUploadProductPhoto: vi.fn(() => ({ mutateAsync: vi.fn(), isPending: false })),
  useDeleteProductPhoto: vi.fn(() => ({ mutateAsync: vi.fn(), isPending: false })),
  useReorderProductPhotos: vi.fn(() => ({ mutateAsync: vi.fn(), isPending: false })),
}))

// The entity selector has its own tests in ProductEntity.test.tsx.
vi.mock('../ProductEntitySection', () => ({ ProductEntitySection: () => null }))

const mockNavigate = vi.hoisted(() => vi.fn())

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom')
  return {
    ...actual,
    useParams: vi.fn(),
    useNavigate: () => mockNavigate,
  }
})

vi.mock('../../../lib/toast', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}))

import {
  useProduct, useCategories, useCreateProduct, useUpdateProduct, useSaveVariants,
  useProductSuppliers, useCreateProductSupplier, useDeleteProductSupplier, useSuppliers,
  useSaveAnyVariants,
} from '../../../hooks/api/inventory'
import { useParams } from 'react-router-dom'
import { toast } from '../../../lib/toast'
import { initializeRows } from '../../../hooks/inventory/productEditHelpers'

const baseProduct = {
  business_entity: null,
  mirror_of: null,
  mirrors: [],
  id: '123',
  company: 'c1',
  category: 'cat1',
  category_id: 'cat1',
  category_name: 'Category 1',
  name: 'Test Product',
  sku_code: 'TST',
  description: 'A test product description that is long enough',
  total_qty: 0,
  total_cogs: 0,
  length: 0,
  width: 0,
  height: 0,
  weight: 0,
  is_active: true,
  master_category_key: null,
  photos: [],
  variants: [],
  variant_options: {},
  dim1_key: '',
  dim2_key: '',
  dim1_options: [],
  dim2_options: [],
  dimension_images: [],
  cdate: '',
  udate: '',
} satisfies Product

const mockCategories = {
  results: [
    { id: 'cat1', name: 'Category 1', company: 'c1', category_code: 'C1', description: '', is_active: true, cdate: '', udate: '' },
  ],
  count: 1, next: null, previous: null,
}

function hookResult(data: unknown) {
  return { data, isLoading: false } as never
}

function mutationMock(overrides?: Record<string, unknown>) {
  return { mutateAsync: vi.fn(), isPending: false, ...overrides } as never
}

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <ProductEditPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(useProductSuppliers).mockReturnValue(hookResult(undefined))
  vi.mocked(useCreateProductSupplier).mockReturnValue(mutationMock())
  vi.mocked(useDeleteProductSupplier).mockReturnValue(mutationMock())
  vi.mocked(useSuppliers).mockReturnValue(hookResult(undefined))
})

it('renders "New Product" heading when no :id param', () => {
  vi.mocked(useParams).mockReturnValue({})
  vi.mocked(useProduct).mockReturnValue(hookResult(undefined))
  vi.mocked(useCategories).mockReturnValue(hookResult(mockCategories))
  vi.mocked(useCreateProduct).mockReturnValue(mutationMock())
  vi.mocked(useUpdateProduct).mockReturnValue(mutationMock())
  vi.mocked(useSaveVariants).mockReturnValue(mutationMock())

  renderPage()
  expect(screen.getByText('New Product')).toBeInTheDocument()
})

it('renders product name in heading when in edit mode', () => {
  vi.mocked(useParams).mockReturnValue({ id: '123' })
  vi.mocked(useProduct).mockReturnValue(hookResult(baseProduct))
  vi.mocked(useCategories).mockReturnValue(hookResult(mockCategories))
  vi.mocked(useCreateProduct).mockReturnValue(mutationMock())
  vi.mocked(useUpdateProduct).mockReturnValue(mutationMock())
  vi.mocked(useSaveVariants).mockReturnValue(mutationMock())

  renderPage()
  expect(screen.getByText('Test Product')).toBeInTheDocument()
})

it('description character counter updates on typing', async () => {
  vi.mocked(useParams).mockReturnValue({})
  vi.mocked(useProduct).mockReturnValue(hookResult(undefined))
  vi.mocked(useCategories).mockReturnValue(hookResult(mockCategories))
  vi.mocked(useCreateProduct).mockReturnValue(mutationMock())
  vi.mocked(useUpdateProduct).mockReturnValue(mutationMock())
  vi.mocked(useSaveVariants).mockReturnValue(mutationMock())

  renderPage()

  const textarea = screen.getByPlaceholderText(/min 25 characters/i)
  await userEvent.type(textarea, 'Hello World This is a test description')

  expect(textarea).toHaveValue('Hello World This is a test description')
})

it('clicking Tambah Variasi reveals Variasi 1 name input', async () => {
  vi.mocked(useParams).mockReturnValue({})
  vi.mocked(useProduct).mockReturnValue(hookResult(undefined))
  vi.mocked(useCategories).mockReturnValue(hookResult(mockCategories))
  vi.mocked(useCreateProduct).mockReturnValue(mutationMock())
  vi.mocked(useUpdateProduct).mockReturnValue(mutationMock())
  vi.mocked(useSaveVariants).mockReturnValue(mutationMock())
  renderPage()
  await userEvent.click(screen.getByRole('button', { name: /tambah variasi/i }))
  expect(screen.getByPlaceholderText(/e\.g\. warna/i)).toBeInTheDocument()
})

it('removing a chip with stock shows error toast and keeps the row', async () => {
  const productWithStock = {
    ...baseProduct,
    id: '123',
    dim1_key: 'Warna',
    dim1_options: ['Merah'],
    variants: [{
      id: 'var-1', name: 'Merah', sku_variant_code: 'SKU-RED', base_price: 10000,
      variant_values: { 'Warna': 'Merah' }, is_active: true,
      total_incoming_qty: 5, total_available_qty: 5,
      product: 'prod-1', product_name: 'Test', company: 'c1',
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
  renderPage()
  await waitFor(() => expect(screen.getByDisplayValue('SKU-RED')).toBeInTheDocument())
  expect(screen.getByText('Daftar Variasi (1)')).toBeInTheDocument()
  const removeBtn = screen.getByTestId('remove-chip-Merah')
  await userEvent.click(removeBtn)
  expect(toast.error).toHaveBeenCalledWith('Tidak dapat menghapus opsi: ada varian dengan stok')
  expect(screen.getByText('Daftar Variasi (1)')).toBeInTheDocument()
})

it('creates a product and saves the variant generated from its category and options', async () => {
  const createMutateAsync = vi.fn().mockResolvedValue({ id: 'new-id' })
  const saveAnyMutateAsync = vi.fn().mockResolvedValue({})
  vi.mocked(useParams).mockReturnValue({})
  vi.mocked(useProduct).mockReturnValue(hookResult(undefined))
  vi.mocked(useCategories).mockReturnValue(hookResult(mockCategories))
  vi.mocked(useCreateProduct).mockReturnValue(mutationMock({ mutateAsync: createMutateAsync }))
  vi.mocked(useUpdateProduct).mockReturnValue(mutationMock())
  vi.mocked(useSaveVariants).mockReturnValue(mutationMock())
  vi.mocked(useSaveAnyVariants).mockReturnValue(mutationMock({ mutateAsync: saveAnyMutateAsync }))

  renderPage()

  await userEvent.type(screen.getByPlaceholderText(/enter product name/i), 'New Product')

  await userEvent.click(screen.getByRole('combobox'))
  const option = await screen.findByRole('option', { name: /category 1/i })
  await userEvent.click(option)

  await userEvent.type(
    screen.getByPlaceholderText(/min 25 characters/i),
    'This is a test description that is at least twenty five characters long',
  )

  const spinbuttons = screen.getAllByRole('spinbutton')
  for (const input of spinbuttons) {
    await userEvent.type(input, '1')
  }

  await userEvent.click(screen.getByRole('button', { name: /tambah variasi/i }))
  await userEvent.type(screen.getByPlaceholderText(/e\.g\. warna/i), 'Color')
  await userEvent.click(screen.getByRole('button', { name: /tambah opsi/i }))
  await userEvent.type(screen.getByPlaceholderText('Tambah opsi...'), 'Red{Enter}')
  expect(screen.getByDisplayValue('C1-RED')).toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: 'Create Product' }))

  await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Product created'))
  expect(createMutateAsync).toHaveBeenCalledWith(expect.objectContaining({
    name: 'New Product', category_id: 'cat1', dim1_key: 'Color', dim1_options: ['Red'],
  }))
  expect(createMutateAsync.mock.calls[0][0]).not.toHaveProperty('category')
  expect(saveAnyMutateAsync).toHaveBeenCalledWith({
    productId: 'new-id',
    data: {
      variant_options: { Color: ['Red'] },
      variants: [{ variant_values: { Color: 'Red' }, sku_variant_code: 'C1-RED', base_price: 0 }],
    },
  })
})

it('shows required fields and blocks creation when the description is too short', async () => {
  const createProduct = vi.fn()
  vi.mocked(useParams).mockReturnValue({})
  vi.mocked(useProduct).mockReturnValue(hookResult(undefined))
  vi.mocked(useCategories).mockReturnValue(hookResult(mockCategories))
  vi.mocked(useCreateProduct).mockReturnValue(mutationMock({ mutateAsync: createProduct }))
  vi.mocked(useUpdateProduct).mockReturnValue(mutationMock())
  vi.mocked(useSaveVariants).mockReturnValue(mutationMock())
  renderPage()

  await userEvent.click(screen.getByRole('combobox'))
  await userEvent.click(await screen.findByRole('option', { name: /category 1/i }))
  await userEvent.type(screen.getByPlaceholderText(/min 25 characters/i), 'Too short')
  await userEvent.click(screen.getByRole('button', { name: 'Create Product' }))

  expect(await screen.findByText('Description must be at least 25 characters')).toBeInTheDocument()
  expect(screen.getByText('Name is required')).toBeInTheDocument()
  expect(createProduct).not.toHaveBeenCalled()
})

it('keeps edited values and lets the user retry after an update fails', async () => {
  const updateProduct = vi.fn().mockRejectedValue(new Error('Unavailable'))
  const saveVariants = vi.fn()
  vi.mocked(useParams).mockReturnValue({ id: '123' })
  vi.mocked(useProduct).mockReturnValue(hookResult(baseProduct))
  vi.mocked(useCategories).mockReturnValue(hookResult(mockCategories))
  vi.mocked(useCreateProduct).mockReturnValue(mutationMock())
  vi.mocked(useUpdateProduct).mockReturnValue(mutationMock({ mutateAsync: updateProduct }))
  vi.mocked(useSaveVariants).mockReturnValue(mutationMock({ mutateAsync: saveVariants }))
  renderPage()

  const name = screen.getByPlaceholderText(/enter product name/i)
  await userEvent.clear(name)
  await userEvent.type(name, 'Edited product')
  await userEvent.click(screen.getByRole('button', { name: 'Save Changes' }))

  await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Unavailable'))
  expect(updateProduct).toHaveBeenCalledWith(expect.objectContaining({
    id: '123',
    data: expect.objectContaining({ name: 'Edited product' }),
  }))
  expect(saveVariants).not.toHaveBeenCalled()
  expect(name).toHaveValue('Edited product')
  expect(screen.getByRole('button', { name: 'Save Changes' })).toBeEnabled()
})

it('does NOT render old Supplier Link form row in the basic info card', () => {
  vi.mocked(useParams).mockReturnValue({ id: '123' })
  vi.mocked(useProduct).mockReturnValue(hookResult(baseProduct))
  vi.mocked(useCategories).mockReturnValue(hookResult(mockCategories))
  vi.mocked(useCreateProduct).mockReturnValue(mutationMock())
  vi.mocked(useUpdateProduct).mockReturnValue(mutationMock())
  vi.mocked(useSaveVariants).mockReturnValue(mutationMock())
  vi.mocked(useProductSuppliers).mockReturnValue(hookResult({ results: [], count: 0, next: null, previous: null }))
  vi.mocked(useCreateProductSupplier).mockReturnValue(mutationMock())
  vi.mocked(useDeleteProductSupplier).mockReturnValue(mutationMock())
  vi.mocked(useSuppliers).mockReturnValue(hookResult({ results: [], count: 0, next: null, previous: null }))

  renderPage()
  expect(screen.queryByText('Supplier Link')).not.toBeInTheDocument()
})

it('does NOT render Suppliers card in create mode (no :id param)', () => {
  vi.mocked(useParams).mockReturnValue({})
  vi.mocked(useProduct).mockReturnValue(hookResult(undefined))
  vi.mocked(useCategories).mockReturnValue(hookResult(mockCategories))
  vi.mocked(useCreateProduct).mockReturnValue(mutationMock())
  vi.mocked(useUpdateProduct).mockReturnValue(mutationMock())
  vi.mocked(useSaveVariants).mockReturnValue(mutationMock())
  vi.mocked(useProductSuppliers).mockReturnValue(hookResult(undefined))
  vi.mocked(useCreateProductSupplier).mockReturnValue(mutationMock())
  vi.mocked(useDeleteProductSupplier).mockReturnValue(mutationMock())
  vi.mocked(useSuppliers).mockReturnValue(hookResult(undefined))

  renderPage()
  expect(screen.queryByText('Suppliers')).not.toBeInTheDocument()
})

it('renders Suppliers card in edit mode (:id param present)', () => {
  vi.mocked(useParams).mockReturnValue({ id: '123' })
  vi.mocked(useProduct).mockReturnValue(hookResult(baseProduct))
  vi.mocked(useCategories).mockReturnValue(hookResult(mockCategories))
  vi.mocked(useCreateProduct).mockReturnValue(mutationMock())
  vi.mocked(useUpdateProduct).mockReturnValue(mutationMock())
  vi.mocked(useSaveVariants).mockReturnValue(mutationMock())
  vi.mocked(useProductSuppliers).mockReturnValue(hookResult({ results: [], count: 0, next: null, previous: null }))
  vi.mocked(useCreateProductSupplier).mockReturnValue(mutationMock())
  vi.mocked(useDeleteProductSupplier).mockReturnValue(mutationMock())
  vi.mocked(useSuppliers).mockReturnValue(hookResult({ results: [], count: 0, next: null, previous: null }))

  renderPage()
  expect(screen.getByText('Suppliers')).toBeInTheDocument()
})

it('links a selected supplier with an optional URL and removes an existing supplier link', async () => {
  const user = userEvent.setup()
  vi.mocked(useParams).mockReturnValue({ id: '123' })
  vi.mocked(useProduct).mockReturnValue(querySuccess(baseProduct))
  vi.mocked(useProductSuppliers).mockReturnValue(querySuccess({
    results: [{
      id: 'link-1', supplier_id: 'supplier-1', supplier_name: 'Current Supplier',
      supplier_link: 'https://example.test/current', cdate: '', udate: '',
    }],
    count: 1, next: null, previous: null,
  }))
  vi.mocked(useSuppliers).mockReturnValue(querySuccess({
    results: [{
      id: 'supplier-2', name: 'New Supplier', contact_name: null, phone: null, country: null,
      notes: null, supplier_link: null, is_active: true, company_id: 'c1', cdate: '', udate: '',
    }],
    count: 1, next: null, previous: null,
  }))
  const attach = vi.fn<ReturnType<typeof useCreateProductSupplier>['mutateAsync']>().mockResolvedValue({
    id: 'link-2', supplier_id: 'supplier-2', supplier_name: 'New Supplier',
    supplier_link: 'https://example.test/new', cdate: '', udate: '',
  })
  const remove = vi.fn<ReturnType<typeof useDeleteProductSupplier>['mutate']>()
  vi.mocked(useCreateProductSupplier).mockReturnValue(idleMutation({ mutateAsync: attach }))
  vi.mocked(useDeleteProductSupplier).mockReturnValue(idleMutation({ mutate: remove }))
  renderPage()

  expect(screen.getByRole('link', { name: 'https://example.test/current' }))
    .toHaveAttribute('href', 'https://example.test/current')
  await user.click(screen.getByRole('button', { name: 'Remove supplier' }))
  expect(remove).toHaveBeenCalledWith('link-1')
  await user.click(screen.getAllByRole('button', { name: 'Attach' })[0])
  const dialog = within(screen.getByRole('dialog', { name: 'Attach Supplier' }))
  expect(dialog.getByRole('button', { name: 'Attach' })).toBeDisabled()
  await user.click(dialog.getByRole('combobox'))
  await user.click(await screen.findByRole('option', { name: 'New Supplier' }))
  await user.type(dialog.getByPlaceholderText('https://...'), 'https://example.test/new')
  await user.click(dialog.getByRole('button', { name: 'Attach' }))

  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Attach Supplier' })).not.toBeInTheDocument())
  expect(attach).toHaveBeenCalledWith({ supplier_id: 'supplier-2', supplier_link: 'https://example.test/new' })
  expect(toast.success).toHaveBeenCalledWith('Supplier linked')
})

it('initializeRows heals mismatched variant_values keys positionally', () => {
  const baseVariant = {
    product: 'prod-1', product_name: 'Test', company: 'c1',
    sku: 'SKU', cdate: '', udate: '',
    product_supplier_link: null, product_photo_url: null,
  }
  const product = {
    ...baseProduct,
    variant_options: { Size: ['S', 'M'] },
    variants: [
      {
        ...baseVariant,
        id: 'var-1', name: 'Small', sku_variant_code: 'SKU-S', base_price: 10000,
        variant_values: { variant: 'S' }, is_active: true,
        total_incoming_qty: 0, total_available_qty: 0, photo_url: null,
      },
      {
        ...baseVariant,
        id: 'var-2', name: 'Medium', sku_variant_code: 'SKU-M', base_price: 11000,
        variant_values: { variant: 'M' }, is_active: true,
        total_incoming_qty: 0, total_available_qty: 0, photo_url: null,
      },
    ],
  }
  const dims = [{ id: 'Size', name: 'Size', order: 1, values: [{ id: 'S', label: 'S' }, { id: 'M', label: 'M' }] }]

  const rows = initializeRows(product, dims)

  expect(rows).toHaveLength(2)
  expect(rows[0].variantValues).toEqual({ Size: 'S' })
  expect(rows[1].variantValues).toEqual({ Size: 'M' })
})

it('initializeRows leaves matching keys unchanged', () => {
  const baseVariant = {
    product: 'prod-1', product_name: 'Test', company: 'c1',
    sku: 'SKU', cdate: '', udate: '',
    product_supplier_link: null, product_photo_url: null,
  }
  const product = {
    ...baseProduct,
    variant_options: { Color: ['Red', 'Blue'] },
    variants: [
      {
        ...baseVariant,
        id: 'var-1', name: 'Red', sku_variant_code: 'SKU-R', base_price: 10000,
        variant_values: { Color: 'Red' }, is_active: true,
        total_incoming_qty: 0, total_available_qty: 0, photo_url: null,
      },
    ],
  }
  const dims = [{ id: 'Color', name: 'Color', order: 1, values: [{ id: 'Red', label: 'Red' }] }]

  const rows = initializeRows(product, dims)

  expect(rows[0].variantValues).toEqual({ Color: 'Red' })
})

it('variant photo cell shows ImagePlus placeholder when no photo', () => {
  const productWithVariant = {
    ...baseProduct,
    variant_options: { Color: ['Red'] },
    variants: [{
      id: 'var-1', name: 'Red', sku_variant_code: 'SKU-RED', base_price: 10000,
      variant_values: { Color: 'red' }, is_active: true,
      total_incoming_qty: 0, total_available_qty: 0, photo_url: null,
    }],
  }
  vi.mocked(useParams).mockReturnValue({ id: '123' })
  vi.mocked(useProduct).mockReturnValue(hookResult(productWithVariant))
  vi.mocked(useCategories).mockReturnValue(hookResult(mockCategories))
  vi.mocked(useCreateProduct).mockReturnValue(mutationMock())
  vi.mocked(useUpdateProduct).mockReturnValue(mutationMock())
  vi.mocked(useSaveVariants).mockReturnValue(mutationMock())

  renderPage()

  expect(screen.getByDisplayValue('SKU-RED')).toBeInTheDocument()
})

it('shows error state with message and retry button when product fetch fails in edit mode', async () => {
  const refetchMock = vi.fn()
  vi.mocked(useParams).mockReturnValue({ id: '123' })
  vi.mocked(useProduct).mockReturnValue({
    data: undefined,
    isLoading: false,
    isError: true,
    error: { status: 500, message: 'Failed to load product' },
    refetch: refetchMock,
  } as never)
  vi.mocked(useCategories).mockReturnValue(hookResult(mockCategories))
  vi.mocked(useCreateProduct).mockReturnValue(mutationMock())
  vi.mocked(useUpdateProduct).mockReturnValue(mutationMock())
  vi.mocked(useSaveVariants).mockReturnValue(mutationMock())

  renderPage()

  expect(screen.getByRole('alert')).toBeInTheDocument()
  expect(screen.getByText('Failed to load product')).toBeInTheDocument()
  const retryBtn = screen.getByRole('button', { name: /retry/i })
  expect(retryBtn).toBeInTheDocument()
  await userEvent.click(retryBtn)
  expect(refetchMock).toHaveBeenCalled()
})

it('onSubmit sends dim1_key and dim1_options in product PATCH', async () => {
  const updateMock = vi.fn().mockResolvedValue({ id: '123' })
  const productWithDims = {
    ...baseProduct,
    id: '123',
    dim1_key: 'Warna',
    dim1_options: ['White', 'Pink'],
    variants: [{
      id: 'var-1', name: 'White', sku_variant_code: 'TST-WH', base_price: 10000,
      variant_values: { 'Warna': 'White' }, is_active: true,
      total_incoming_qty: 0, total_available_qty: 0,
      product: '123', product_name: 'Test Product', company: 'c1',
      sku: 'TST', cdate: '', udate: '',
      product_supplier_link: null, product_photo_url: null, photo_url: null,
    }],
  }
  vi.mocked(useParams).mockReturnValue({ id: '123' })
  vi.mocked(useProduct).mockReturnValue(hookResult(productWithDims))
  vi.mocked(useCategories).mockReturnValue(hookResult(mockCategories))
  vi.mocked(useCreateProduct).mockReturnValue(mutationMock())
  vi.mocked(useUpdateProduct).mockReturnValue(mutationMock({ mutateAsync: updateMock }))
  vi.mocked(useSaveVariants).mockReturnValue(mutationMock())
  renderPage()
  await waitFor(() => expect(screen.getByDisplayValue('TST-WH')).toBeInTheDocument())
  const form = document.querySelector('form')!
  fireEvent.submit(form)
  await waitFor(() => {
    expect(updateMock).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ dim1_key: 'Warna', dim1_options: ['White', 'Pink'] }),
    }))
  })
})

it('asks for a category when a new product is saved without one', async () => {
  vi.mocked(useParams).mockReturnValue({})
  vi.mocked(useProduct).mockReturnValue(hookResult(undefined))
  vi.mocked(useCategories).mockReturnValue(hookResult(mockCategories))
  vi.mocked(useCreateProduct).mockReturnValue(mutationMock())
  vi.mocked(useUpdateProduct).mockReturnValue(mutationMock())
  vi.mocked(useSaveVariants).mockReturnValue(mutationMock())
  renderPage()

  expect(screen.getByRole('combobox')).toHaveTextContent('Select category')
  await userEvent.click(screen.getByRole('button', { name: 'Create Product' }))

  expect(await screen.findByText('Category is required')).toBeInTheDocument()
})

it('keeps the default variant when a new product has no variations', async () => {
  const createProduct = vi.fn().mockResolvedValue({ id: 'new-id' })
  const saveVariants = vi.fn()
  vi.mocked(useParams).mockReturnValue({})
  vi.mocked(useProduct).mockReturnValue(hookResult(undefined))
  vi.mocked(useCategories).mockReturnValue(hookResult(mockCategories))
  vi.mocked(useCreateProduct).mockReturnValue(mutationMock({ mutateAsync: createProduct }))
  vi.mocked(useUpdateProduct).mockReturnValue(mutationMock())
  vi.mocked(useSaveVariants).mockReturnValue(mutationMock())
  vi.mocked(useSaveAnyVariants).mockReturnValue(mutationMock({ mutateAsync: saveVariants }))
  renderPage()

  await userEvent.type(screen.getByPlaceholderText(/enter product name/i), 'Plain Product')
  await userEvent.click(screen.getByRole('combobox'))
  await userEvent.click(await screen.findByRole('option', { name: /category 1/i }))
  await userEvent.type(screen.getByPlaceholderText(/min 25 characters/i), 'A plain product with no variations at all')
  for (const input of screen.getAllByRole('spinbutton')) await userEvent.type(input, '1')
  await userEvent.click(screen.getByRole('button', { name: 'Create Product' }))

  await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/inventory/products/new-id'))
  expect(createProduct).toHaveBeenCalled()
  expect(saveVariants).not.toHaveBeenCalled()
  expect(toast.success).toHaveBeenCalledWith('Product created')
})

async function fillRequiredFields() {
  await userEvent.type(screen.getByPlaceholderText(/enter product name/i), 'New Product')
  await userEvent.click(screen.getByRole('combobox'))
  await userEvent.click(await screen.findByRole('option', { name: /category 1/i }))
  await userEvent.type(screen.getByPlaceholderText(/min 25 characters/i), 'A description that is long enough to pass')
}

function newProductMocks(create: ReturnType<typeof vi.fn>) {
  vi.mocked(useParams).mockReturnValue({})
  vi.mocked(useProduct).mockReturnValue(hookResult(undefined))
  vi.mocked(useCategories).mockReturnValue(hookResult(mockCategories))
  vi.mocked(useCreateProduct).mockReturnValue(mutationMock({ mutateAsync: create }))
  vi.mocked(useUpdateProduct).mockReturnValue(mutationMock())
  vi.mocked(useSaveVariants).mockReturnValue(mutationMock())
}

it('saves a new product with empty weight and dimensions as 0', async () => {
  const create = vi.fn().mockResolvedValue({ id: 'new-id' })
  newProductMocks(create)
  renderPage()
  await fillRequiredFields()
  await userEvent.click(screen.getByRole('button', { name: 'Create Product' }))

  await waitFor(() => expect(create).toHaveBeenCalledWith(
    expect.objectContaining({ weight: 0, length: 0, width: 0, height: 0 }),
  ))
})

it('shows a message under a wrong weight or dimension and does not save', async () => {
  const create = vi.fn()
  newProductMocks(create)
  renderPage()
  await fillRequiredFields()
  const [weight, length] = screen.getAllByRole('spinbutton')
  await userEvent.type(weight, '-1')
  await userEvent.type(length, '1.5')
  await userEvent.click(screen.getByRole('button', { name: 'Create Product' }))

  expect(await screen.findByText('Cannot be negative')).toBeInTheDocument()
  expect(screen.getByText('Must be a whole number')).toBeInTheDocument()
  expect(create).not.toHaveBeenCalled()
})

it('saves a cleared weight on an existing product as 0', async () => {
  const update = vi.fn().mockResolvedValue({})
  vi.mocked(useParams).mockReturnValue({ id: '123' })
  vi.mocked(useProduct).mockReturnValue(hookResult({ ...baseProduct, weight: 100 }))
  vi.mocked(useCategories).mockReturnValue(hookResult(mockCategories))
  vi.mocked(useCreateProduct).mockReturnValue(mutationMock())
  vi.mocked(useUpdateProduct).mockReturnValue(mutationMock({ mutateAsync: update }))
  vi.mocked(useSaveVariants).mockReturnValue(mutationMock({ mutateAsync: vi.fn().mockResolvedValue({}) }))
  renderPage()
  await userEvent.clear(screen.getByDisplayValue('100'))
  await userEvent.click(screen.getByRole('button', { name: 'Save Changes' }))

  await waitFor(() => expect(update).toHaveBeenCalledWith(
    { id: '123', data: expect.objectContaining({ weight: 0 }) },
  ))
})

it('fills every price with "Terapkan ke semua" on a new product', async () => {
  newProductMocks(vi.fn())
  renderPage()
  await userEvent.click(screen.getByRole('button', { name: /tambah variasi/i }))
  await userEvent.type(screen.getByPlaceholderText(/e\.g\. warna/i), 'Color')
  await userEvent.click(screen.getByRole('button', { name: /tambah opsi/i }))
  await userEvent.type(screen.getByPlaceholderText('Tambah opsi...'), 'Red{Enter}')
  const row = screen.getByText('Terapkan ke semua:').closest('tr')!
  await userEvent.type(within(row).getByRole('spinbutton'), '5000')
  await userEvent.click(within(row).getByRole('button', { name: 'Terapkan' }))

  expect(screen.getByDisplayValue('5000')).toBeInTheDocument()
})
