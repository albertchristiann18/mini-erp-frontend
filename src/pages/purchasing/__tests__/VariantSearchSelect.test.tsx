import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ComponentProps } from 'react'
import { vi, it, expect, onTestFinished } from 'vitest'
import type { useVariantSearch } from '../../../hooks/api/inventory'
import { queryLoading, querySuccess } from '../../../test/queryHookFixtures'
import type { PaginatedResponse, ProductVariantStock } from '../../../types/inventory'
import type { ReplenishmentItem } from '../../../types/purchasing'
import { AddItemModal } from '../PurchaseOrderDetail/AddItemModal'
import type { QuickCreateProductModal } from '../../../components/ui/QuickCreateProduct'
import { VariantSearchSelect } from '../../../components/ui/VariantSearchSelect'
import { Dialog, DialogContent, DialogTitle } from '../../../components/ui/dialog'

const mockUseVariantSearch = vi.fn()

vi.mock('../../../hooks/api/inventory', () => ({
  useVariantSearch: (...args: unknown[]) => mockUseVariantSearch(...args),
}))

vi.mock('../../../components/ui/QuickCreateProduct', () => ({
  QuickCreateProductModal: ({ open, onCreated }: ComponentProps<typeof QuickCreateProductModal>) => open && (
    <button type="button" onClick={() => onCreated([
      { id: 'new-red', label: 'New Red', productId: 'new-product', productName: 'New Product', productSupplierLink: null, productPhotoUrl: null },
      { id: 'new-blue', label: 'New Blue', productId: 'new-product', productName: 'New Product', productSupplierLink: null, productPhotoUrl: null },
    ])}>
      Use new variants
    </button>
  ),
}))

const mockVariant: ProductVariantStock = {
  id: 'v1',
  name: 'Red Variant',
  sku_variant_code: 'RED-001',
  product: 'prod-1',
  product_name: 'Product A',
  product_sku: 'PROD-1',
  category_name: 'Clothing',
  product_supplier_link: null,
  product_photo_url: null,
  base_price: 100,
  total_available_qty: 50,
  physical_qty: 50,
  is_active: true,
  mirror_of: null,
  last_unit_price_foreign: '15.50',
  last_currency: 'CNY',
  last_discounted_unit_price_foreign: null,
}

function renderSelect(onSelect = vi.fn()) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <VariantSearchSelect value="" onSelect={onSelect} />
    </QueryClientProvider>,
  )
}

it('test_on_select_passes_last_price', async () => {
  mockUseVariantSearch.mockReturnValue({ data: { results: [mockVariant], count: 1, next: null, previous: null }, isLoading: false })
  const onSelect = vi.fn()

  renderSelect(onSelect)

  const trigger = screen.getByRole('button', { name: /select variant/i })
  await userEvent.click(trigger)

  const variantButton = await screen.findByRole('button', { name: /Product A/ })
  await userEvent.click(variantButton)

  expect(onSelect).toHaveBeenCalledWith(
    'v1',
    'Red Variant (RED-001)',
    'prod-1',
    'Product A',
    null,
    null,
    '15.50',
    'CNY',
    null,
  )
})

it('shows loading and empty search states, and accepts a search for an eligible variant', async () => {
  const user = userEvent.setup()
  const excludedVariant = { ...mockVariant, id: 'excluded', product_name: 'Already on Order' }
  const variantSearch: typeof useVariantSearch = ({ search }) => {
    if (!search) return queryLoading<PaginatedResponse<ProductVariantStock>>()
    const results = search === 'RED-001' ? [mockVariant, excludedVariant] : []
    return querySuccess({ results, count: results.length, next: null, previous: null })
  }
  mockUseVariantSearch.mockImplementation(variantSearch)
  const onSelect = vi.fn()
  render(
    <>
      <button type="button">Outside dropdown</button>
      <VariantSearchSelect value="" onSelect={onSelect} excludeVariantIds={new Set(['excluded'])} supplierId="supplier-1" />
    </>,
  )

  const trigger = screen.getByRole('button', { name: 'Select variant' })
  await user.click(trigger)
  expect(screen.getByText('Loading...')).toBeInTheDocument()
  const search = screen.getByPlaceholderText('Search name or SKU...')
  await user.type(search, 'unknown{Enter}')
  expect(screen.getByText('No variants found')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Outside dropdown' }))
  expect(search).not.toBeInTheDocument()

  await user.click(trigger)
  const reopened = screen.getByPlaceholderText('Search name or SKU...')
  await user.clear(reopened)
  await user.type(reopened, 'RED-001')
  await user.click(screen.getByRole('button', { name: 'Search' }))
  expect(screen.queryByText('Already on Order')).not.toBeInTheDocument()
  expect(mockUseVariantSearch).toHaveBeenLastCalledWith({
    search: 'RED-001', page_size: 10, supplier_id: 'supplier-1',
  }, true)
  await user.click(screen.getByRole('button', { name: /product a/i }))
  expect(onSelect).toHaveBeenCalledWith('v1', 'Red Variant (RED-001)', 'prod-1', 'Product A', null, null, '15.50', 'CNY', null)
  expect(reopened).not.toBeInTheDocument()
})

it('adds both newly created variants and applies the bulk quantity and discount price', async () => {
  const user = userEvent.setup()
  const onAdd = vi.fn()
  const onClose = vi.fn()
  const stock: ReplenishmentItem = {
    variant_id: 'new-red', sku_variant_code: 'NEW-R', variant_name: 'Red', product_name: 'New Product',
    stock_on_hand: 12, incoming_qty: 4, avg_sales_7d: 2, avg_sales_14d: 2, avg_sales_30d: 2,
  }
  mockUseVariantSearch.mockReturnValue(querySuccess({
    results: [], count: 0, next: null, previous: null,
  }) satisfies ReturnType<typeof useVariantSearch>)
  render(<AddItemModal
    open onAdd={onAdd} onClose={onClose} hasDiscount stockMap={new Map([['new-red', stock]])}
    currency="CNY" avgWindow={7} excludeVariantIds={new Set()} supplierId="supplier-1"
  />)

  const dialog = within(screen.getByRole('dialog', { name: 'Add Items' }))
  await user.click(dialog.getByRole('button', { name: 'Filter by supplier' }))
  expect(dialog.getByRole('button', { name: 'Filtered off' })).toBeInTheDocument()
  await user.click(dialog.getByRole('button', { name: 'Search variant...' }))
  expect(mockUseVariantSearch).toHaveBeenLastCalledWith({ search: undefined, page_size: 10 }, true)
  await user.click(dialog.getByRole('button', { name: /new product/i }))
  await user.click(dialog.getByRole('button', { name: 'Use new variants' }))

  expect(dialog.getByRole('button', { name: 'New Red' })).toBeInTheDocument()
  expect(dialog.getByRole('button', { name: 'New Blue' })).toBeInTheDocument()
  const [bulkPrice, bulkQty] = dialog.getAllByPlaceholderText('Apply to all rows')
  await user.type(bulkPrice, '13')
  await user.type(bulkQty, '6')
  expect(dialog.getByText(/SOH 12 · Inc 4 · 2\.0\/d · DOI 8d → 11d/)).toBeInTheDocument()
  await user.click(dialog.getByRole('button', { name: 'Add 2 items' }))

  expect(onAdd).toHaveBeenCalledWith([
    expect.objectContaining({ product_variant_id: 'new-red', ordered_qty: '6', unit_price_foreign: '13', discounted_unit_price_foreign: '13' }),
    expect.objectContaining({ product_variant_id: 'new-blue', ordered_qty: '6', unit_price_foreign: '13', discounted_unit_price_foreign: '13' }),
  ])
  expect(onClose).toHaveBeenCalledOnce()
})

it('names its search controls and tells whether the list is open', async () => {
  const user = userEvent.setup()
  mockUseVariantSearch.mockReturnValue(querySuccess({ results: [], count: 0, next: null, previous: null }))
  renderSelect()
  const trigger = screen.getByRole('button', { name: 'Select variant' })
  expect(trigger).toHaveAttribute('aria-haspopup', 'dialog')
  expect(trigger).toHaveAttribute('aria-expanded', 'false')

  await user.click(trigger)

  expect(trigger).toHaveAttribute('aria-expanded', 'true')
  expect(screen.getByRole('textbox', { name: 'Search variants' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Search' })).toBeInTheDocument()
  expect(screen.getByRole('dialog', { name: 'Choose variant' })).toBeInTheDocument()
})

it('says the search failed instead of reporting no variants', async () => {
  const user = userEvent.setup()
  const refetch = vi.fn()
  mockUseVariantSearch.mockReturnValue({ data: undefined, isLoading: false, isError: true, refetch })
  renderSelect()

  await user.click(screen.getByRole('button', { name: 'Select variant' }))

  expect(screen.getByRole('alert')).toHaveTextContent('Could not load variants')
  expect(screen.queryByText('No variants found')).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Retry' }))
  expect(refetch).toHaveBeenCalledOnce()
})

it('places the list below its trigger inside a scrolled dialog', async () => {
  mockUseVariantSearch.mockReturnValue(querySuccess({ results: [], count: 0, next: null, previous: null }))
  render(<div role="dialog" aria-label="Order"><VariantSearchSelect value="" onSelect={vi.fn()} /></div>)
  const dialog = screen.getByRole('dialog', { name: 'Order' })
  dialog.scrollTop = 120
  dialog.scrollLeft = 30

  await userEvent.click(screen.getByRole('button', { name: 'Select variant' }))

  // jsdom has no layout: every rect is 0, so only the scroll offsets and the 4px gap remain.
  expect(screen.getByRole('dialog', { name: 'Choose variant' })).toHaveStyle({ top: '124px', left: '30px' })
})

it('keeps the list inside the right edge of the dialog', async () => {
  mockUseVariantSearch.mockReturnValue(querySuccess({ results: [], count: 0, next: null, previous: null }))
  render(<div role="dialog" aria-label="Order"><VariantSearchSelect value="" onSelect={vi.fn()} /></div>)
  const dialog = screen.getByRole('dialog', { name: 'Order' })
  Object.defineProperty(dialog, 'clientWidth', { value: 500 })
  dialog.scrollLeft = 30
  const trigger = screen.getByRole('button', { name: 'Select variant' })
  vi.spyOn(trigger.parentElement!, 'getBoundingClientRect').mockReturnValue({ left: 400, bottom: 28, width: 100 } as DOMRect)

  await userEvent.click(trigger)

  // 500 wide dialog minus the 288 list, plus the scrolled distance.
  expect(screen.getByRole('dialog', { name: 'Choose variant' })).toHaveStyle({ left: '242px' })
})

function spyOnScrollIntoView() {
  const spy = vi.spyOn(Element.prototype, 'scrollIntoView')
  spy.mockClear()
  onTestFinished(() => spy.mockRestore())
  return spy
}

it('scrolls the list into view in a dialog, and again once results replace "Loading..."', async () => {
  const scrollIntoView = spyOnScrollIntoView()
  mockUseVariantSearch.mockReturnValue(queryLoading<PaginatedResponse<ProductVariantStock>>())
  const ui = () => <div role="dialog" aria-label="Order"><VariantSearchSelect value="" onSelect={vi.fn()} /></div>
  const { rerender } = render(ui())

  await userEvent.click(screen.getByRole('button', { name: 'Select variant' }))

  expect(scrollIntoView).toHaveBeenCalledExactlyOnceWith({ block: 'nearest' })
  expect(scrollIntoView.mock.contexts[0]).toBe(screen.getByRole('dialog', { name: 'Choose variant' }))
  scrollIntoView.mockClear()
  mockUseVariantSearch.mockReturnValue(querySuccess({ results: [mockVariant], count: 1, next: null, previous: null }))
  rerender(ui())
  expect(scrollIntoView).toHaveBeenCalledExactlyOnceWith({ block: 'nearest' })
})

it('does not scroll the page when the list opens outside a dialog', async () => {
  const scrollIntoView = spyOnScrollIntoView()
  mockUseVariantSearch.mockReturnValue(querySuccess({ results: [], count: 0, next: null, previous: null }))
  renderSelect()

  await userEvent.click(screen.getByRole('button', { name: 'Select variant' }))

  expect(scrollIntoView).not.toHaveBeenCalled()
})

it('opens the list in the scrolling body of a dialog, with Close outside it', async () => {
  mockUseVariantSearch.mockReturnValue(querySuccess({ results: [], count: 0, next: null, previous: null }))
  render(
    <Dialog open>
      <DialogContent aria-describedby={undefined}>
        <DialogTitle>Order</DialogTitle>
        <VariantSearchSelect value="" onSelect={vi.fn()} />
      </DialogContent>
    </Dialog>,
  )

  await userEvent.click(screen.getByRole('button', { name: 'Select variant' }))

  const body = screen.getByRole('dialog', { name: 'Order' }).querySelector<HTMLElement>('[data-dialog-body]')
  expect(body).toContainElement(screen.getByRole('dialog', { name: 'Choose variant' }))
  expect(body).not.toContainElement(screen.getByRole('button', { name: 'Close' }))
})
