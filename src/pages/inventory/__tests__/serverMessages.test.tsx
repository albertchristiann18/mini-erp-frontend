/**
 * The server's own words must reach the user. Every case replies through MSW, so the real
 * axios interceptor shapes the error; a hand-made rejected value would hide the bug.
 */
import { act, render, renderHook, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import type { PropsWithChildren, ReactNode } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import { CategoryFormModal } from '../../../components/ui/CategoryFormModal'
import { useProductDetail } from '../../../hooks/inventory/useProductDetail'
import { useProductEdit } from '../../../hooks/inventory/useProductEdit'
import { toast } from '../../../lib/toast'
import { apiBaseUrl, createAuthQueryWrapper, registerApiServer } from '../../../test/apiHookTestUtils'
import { server } from '../../../test/mswServer'
import BrandsPage from '../BrandsPage'
import CategoriesPage from '../CategoriesPage'
import ColorAbbreviationsPage from '../ColorAbbreviationsPage'
import { PhotoUploadGrid } from '../PhotoUploadGrid'
import { WarehouseFormModal } from '../WarehouseFormModal'

vi.mock('../../../lib/toast', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }))

registerApiServer()
beforeEach(() => vi.clearAllMocks())

const url = (path: string) => `${apiBaseUrl}${path}`
const page = <T,>(results: T[]) => HttpResponse.json({ count: results.length, results, next: null, previous: null })
const refuse = (error: string, status = 400) => () => HttpResponse.json({ error }, { status })

function wrap(path = '/', route = '/', role: string | null = null) {
  const AuthWrapper = createAuthQueryWrapper(role)
  return function Wrapper({ children }: PropsWithChildren) {
    return (
      <AuthWrapper>
        <MemoryRouter initialEntries={[path]}>
          <Routes><Route path={route} element={children} /></Routes>
        </MemoryRouter>
      </AuthWrapper>
    )
  }
}
const show = (ui: ReactNode) => render(ui, { wrapper: wrap() })

it('shows every linked product when a category delete is refused', async () => {
  server.use(
    http.get(url('/category/'), () => page([{ id: 'k1', name: 'Dress', category_code: 'DRS', description: '', is_active: true }])),
    http.delete(url('/category/k1/'), () => HttpResponse.json({
      error: 'Cannot delete category — products are linked',
      products: [{ name: 'Red Dress', sku_code: 'DRS-001' }, { name: 'Blue Dress', sku_code: 'DRS-002' }],
    }, { status: 409 })),
  )
  const user = userEvent.setup()
  const { baseElement } = show(<CategoriesPage />)
  await screen.findByRole('cell', { name: 'Dress' })
  await user.click(baseElement.querySelector<HTMLElement>('.lucide-trash-2')!.closest('button')!)
  await user.click(screen.getByRole('button', { name: 'Delete' }))

  expect(await screen.findByRole('dialog', { name: 'Cannot Delete Category' })).toBeInTheDocument()
  expect(screen.getByText('Red Dress')).toBeInTheDocument()
  expect(screen.getByText('Blue Dress')).toBeInTheDocument()
})

it('says why a brand was not saved', async () => {
  const reason = 'Brand with this name already exists for this company'
  server.use(
    http.get(url('/business-entities/'), () => page([])),
    http.post(url('/business-entities/'), refuse(reason)),
  )
  const user = userEvent.setup()
  render(<BrandsPage />, { wrapper: wrap('/', '/', 'admin') })
  await user.click(screen.getByRole('button', { name: 'New Brand' }))
  await user.type(screen.getByPlaceholderText('Brand name'), 'Acme')
  await user.click(screen.getByRole('button', { name: 'Create' }))

  await waitFor(() => expect(toast.error).toHaveBeenCalledWith(reason))
})

it('says why a category was not saved', async () => {
  server.use(http.post(url('/category/'), () => HttpResponse.json(
    { category_code: ['This code is already in use.'] }, { status: 400 },
  )))
  const user = userEvent.setup()
  show(<CategoryFormModal open onClose={vi.fn()} />)
  await user.type(screen.getByPlaceholderText('e.g. Dress'), 'Dress')
  await user.type(screen.getByPlaceholderText('e.g. DRS'), 'DRS')
  await user.click(screen.getByRole('button', { name: 'Create' }))

  await waitFor(() => expect(toast.error).toHaveBeenCalledWith('This code is already in use.'))
})

it('says why a warehouse was not saved', async () => {
  server.use(http.post(url('/warehouse/'), refuse('Warehouse name is taken.')))
  const user = userEvent.setup()
  show(<WarehouseFormModal open onClose={vi.fn()} />)
  await user.type(screen.getByPlaceholderText('Warehouse name'), 'Main')
  await user.click(screen.getByRole('button', { name: 'Create' }))

  await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Warehouse name is taken.'))
})

it('says why a colour was not saved', async () => {
  server.use(
    http.get(url('/sourcing-pool/color-abbreviations/'), () => HttpResponse.json([])),
    http.post(url('/sourcing-pool/color-abbreviations/'), refuse('abbreviation is required')),
  )
  const user = userEvent.setup()
  show(<ColorAbbreviationsPage />)
  await user.click(await screen.findByRole('button', { name: 'Add Color' }))
  await user.type(screen.getByLabelText('Color Name'), 'Coral')
  await user.type(screen.getByLabelText('Abbreviation'), 'CRL')
  await user.click(screen.getByRole('button', { name: 'Add' }))

  await waitFor(() => expect(toast.error).toHaveBeenCalledWith('abbreviation is required'))
})

it('says why a photo was not deleted', async () => {
  server.use(http.delete(url('/product/p1/photos/ph1/'), refuse('Photo is in use.')))
  const user = userEvent.setup()
  show(
    <PhotoUploadGrid productId="p1" photos={[{ id: 'ph1', image_url: '', order: 0, is_primary: true }]}
      pendingFiles={[]} onPhotosChange={vi.fn()} onPendingFilesChange={vi.fn()} />,
  )
  await user.click(screen.getByRole('button'))

  await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Photo is in use.'))
})

const product = {
  id: 'p1', business_entity: null, mirror_of: null, mirrors: [], category_id: 'k1', name: 'Shirt', sku_code: 'TST', description: 'A description that is long enough.',
  is_active: true, weight: 0, length: 0, width: 0, height: 0, photos: [], variants: [], variant_options: {},
  dim1_key: '', dim2_key: '', dim1_options: [], dim2_options: [], dimension_images: [], specifications: {},
}
const productHandlers = () => [
  http.get(url('/product/p1/'), () => HttpResponse.json(product)),
  http.get(url('/product-suppliers/'), () => page([])),
  http.get(url('/suppliers/'), () => page([])),
  http.get(url('/category/'), () => page([])),
]

it('says why a supplier link was not updated', async () => {
  server.use(...productHandlers(), http.patch(url('/product-suppliers/s1/'), () => HttpResponse.json(
    { supplier_link: ['Enter a valid URL.'] }, { status: 400 },
  )))
  const { result } = renderHook(() => useProductDetail(), { wrapper: wrap('/p1', '/:id') })
  await waitFor(() => expect(result.current).not.toBeNull())
  act(() => { result.current.setEditingSupplierLinkId('s1'); result.current.setEditingSupplierLink('x') })
  await act(async () => result.current.handleSaveSupplierLink())

  expect(toast.error).toHaveBeenCalledWith('Enter a valid URL.')
})

it('says why variants were not saved after the product was', async () => {
  server.use(
    ...productHandlers(),
    http.patch(url('/product/p1/'), () => HttpResponse.json({})),
    http.post(url('/product/p1/save_variants/'), refuse('Variant SKU already in use.')),
  )
  const { result } = renderHook(() => useProductEdit(), { wrapper: wrap('/p1', '/:id') })
  await waitFor(() => expect(result.current?.product).toBeDefined())
  await act(async () => result.current.onSubmit({ name: 'Shirt', category: 'k1', description: product.description }))

  expect(toast.error).toHaveBeenCalledWith('Info produk tersimpan. Gagal menyimpan varian — Variant SKU already in use.')
})

it('says why a product was not saved', async () => {
  server.use(...productHandlers(), http.patch(url('/product/p1/'), () => HttpResponse.json(
    { detail: 'Product is archived.' }, { status: 409 },
  )))
  const { result } = renderHook(() => useProductEdit(), { wrapper: wrap('/p1', '/:id') })
  await waitFor(() => expect(result.current?.product).toBeDefined())
  await act(async () => result.current.onSubmit({ name: 'Shirt', category: 'k1', description: product.description }))

  expect(toast.error).toHaveBeenCalledWith('Product is archived.')
})
