import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { vi, it, expect } from 'vitest'
import BulkStockUpdatePage from '../BulkStockUpdatePage'

vi.mock('../../../hooks/api/inventory', () => ({
  useWarehouses: vi.fn(),
  useAdjustStock: vi.fn(),
  useInventorySummary: vi.fn(),
  useSearchVariantStocks: vi.fn(),
}))

import { useWarehouses, useAdjustStock, useSearchVariantStocks, useInventorySummary } from '../../../hooks/api/inventory'

const mockVariants = {
  results: [
    { id: 'v1', name: 'Red', product_name: 'Shirt', sku_variant_code: 'SHT-RED', product: 'p1', product_sku: 'SHT', category_name: 'Apparel', base_price: 100, total_available_qty: 50, physical_qty: 50, is_active: true },
    { id: 'v2', name: 'Blue', product_name: 'Shirt', sku_variant_code: 'SHT-BLU', product: 'p1', product_sku: 'SHT', category_name: 'Apparel', base_price: 100, total_available_qty: 30, physical_qty: 30, is_active: true },
    { id: 'v3', name: 'Large', product_name: 'Pants', sku_variant_code: 'PNT-LRG', product: 'p2', product_sku: 'PNT', category_name: 'Apparel', base_price: 200, total_available_qty: 20, physical_qty: 20, is_active: true },
  ],
  count: 3, next: null, previous: null,
}

const mockWarehouses = {
  results: [
    { id: 'w1', name: 'Warehouse A', company: 'c1', address: '', is_active: true, cdate: '', udate: '' },
    { id: 'w2', name: 'Warehouse B', company: 'c1', address: '', is_active: true, cdate: '', udate: '' },
  ],
  count: 2, next: null, previous: null,
}

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <BulkStockUpdatePage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const hookResult = (data: unknown) => ({ data, isLoading: false }) as never
const summary = { products: [{ variants: [
  { variant_id: 'v1', total_qty: 50, warehouse_stocks: { w1: 50 }, latest_layer_unit_cost: null },
  { variant_id: 'v3', total_qty: 20, warehouse_stocks: { w1: 20 }, latest_layer_unit_cost: null },
] }] }
vi.mocked(useInventorySummary).mockReturnValue(hookResult(summary))
const searchMutationResult = (mutateAsync: unknown) =>
  ({ mutateAsync, isPending: false }) as never

it('renders "Back to Stock" button', () => {
  vi.mocked(useWarehouses).mockReturnValue(hookResult(mockWarehouses))
  vi.mocked(useAdjustStock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false } as never)
  vi.mocked(useSearchVariantStocks).mockReturnValue(searchMutationResult(vi.fn()))
  renderPage()
  expect(screen.getByRole('button', { name: /back to stock/i })).toBeInTheDocument()
})

it('searching with Enter shows results', async () => {
  const mutateAsync = vi.fn().mockResolvedValue({ results: mockVariants.results.slice(0, 2), count: 2, next: null, previous: null })
  vi.mocked(useWarehouses).mockReturnValue(hookResult(mockWarehouses))
  vi.mocked(useAdjustStock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false } as never)
  vi.mocked(useSearchVariantStocks).mockReturnValue(searchMutationResult(mutateAsync))
  renderPage()

  const input = screen.getByPlaceholderText('Search by product name or SKU...')
  await userEvent.type(input, 'Shirt')
  await userEvent.keyboard('{Enter}')

  expect(await screen.findByText(/Shirt · Red/)).toBeInTheDocument()
  expect(await screen.findByText(/Shirt · Blue/)).toBeInTheDocument()
  expect(screen.queryByText(/Pants · Large/)).not.toBeInTheDocument()
})

it('clicking "Add" on a result adds a row to the table', async () => {
  const mutateAsync = vi.fn().mockResolvedValue(mockVariants)
  vi.mocked(useWarehouses).mockReturnValue(hookResult(mockWarehouses))
  vi.mocked(useAdjustStock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false } as never)
  vi.mocked(useSearchVariantStocks).mockReturnValue(searchMutationResult(mutateAsync))
  renderPage()

  const input = screen.getByPlaceholderText('Search by product name or SKU...')
  await userEvent.type(input, 'Shirt')
  await userEvent.keyboard('{Enter}')

  await userEvent.click(screen.getAllByRole('button', { name: /\+ add/i })[0])

  expect(screen.getByText('Step 2 — Set Warehouse & Quantity')).toBeInTheDocument()
  expect(screen.getByText('Shirt')).toBeInTheDocument()
})

it('requires a unit cost when no layer exists and accepts an explicitly zero cost', async () => {
  const bulkMutateAsync = vi.fn().mockResolvedValue({ summary: { successful: 1, failed: 0 } })
  const searchMutateAsync = vi.fn().mockResolvedValue(mockVariants)
  vi.mocked(useWarehouses).mockReturnValue(hookResult(mockWarehouses))
  vi.mocked(useAdjustStock).mockReturnValue({ mutateAsync: bulkMutateAsync, isPending: false } as never)
  vi.mocked(useSearchVariantStocks).mockReturnValue(searchMutationResult(searchMutateAsync))
  renderPage()

  const input = screen.getByPlaceholderText('Search by product name or SKU...')
  await userEvent.type(input, 'Shirt')
  await userEvent.keyboard('{Enter}')
  await userEvent.click(screen.getAllByRole('button', { name: /\+ add/i })[0])

  const warehouseTriggers = screen.getAllByRole('combobox')
  await userEvent.click(warehouseTriggers[0])
  await userEvent.click(screen.getByRole('option', { name: /warehouse a/i }))

  const qtyInput = screen.getByLabelText('Qty')
  await userEvent.type(qtyInput, '10')

  const updateButton = screen.getByRole('button', { name: /update/i })
  expect(updateButton).toBeDisabled()
  expect(screen.getByLabelText('Unit Cost (IDR)')).toHaveValue(null)
  await userEvent.type(screen.getByLabelText('Unit Cost (IDR)'), '0')
  await userEvent.click(updateButton)

  expect(bulkMutateAsync).toHaveBeenCalledWith([
    { variant_id: 'v1', warehouse_id: 'w1', qty: 10, type: 'add', unit_cost: '0' },
  ])
})

it('uses selected warehouse stock to require a fixed reason and send notes on reducing to zero', async () => {
  const save = vi.fn().mockResolvedValue({ results: [{ variant_id: 'v1' }], errors: [], summary: { successful: 1, failed: 0 } })
  vi.mocked(useWarehouses).mockReturnValue(hookResult(mockWarehouses))
  vi.mocked(useAdjustStock).mockReturnValue({ mutateAsync: save, isPending: false } as never)
  vi.mocked(useSearchVariantStocks).mockReturnValue(searchMutationResult(vi.fn().mockResolvedValue(mockVariants)))
  renderPage()

  await userEvent.type(screen.getByPlaceholderText('Search by product name or SKU...'), 'Shirt{enter}')
  await userEvent.click(screen.getAllByRole('button', { name: /\+ add/i })[0])
  await userEvent.click(screen.getAllByRole('combobox')[0])
  await userEvent.click(screen.getByRole('option', { name: /warehouse a/i }))
  await userEvent.click(screen.getAllByRole('combobox')[1])
  await userEvent.click(screen.getByRole('option', { name: 'Set' }))
  fireEvent.change(screen.getByLabelText('Qty'), { target: { value: '0' } })

  const updateButton = screen.getByRole('button', { name: /update/i })
  expect(updateButton).toBeDisabled()
  await userEvent.click(screen.getByRole('combobox', { name: 'Reason' }))
  await userEvent.click(screen.getByRole('option', { name: 'Endorse' }))
  await userEvent.type(screen.getByLabelText('Notes'), 'Sample stock issued')
  await userEvent.click(updateButton)

  expect(save).toHaveBeenCalledWith([{ variant_id: 'v1', warehouse_id: 'w1', type: 'set', qty: 0, reason: 'endorse', note: 'Sample stock issued' }])
})

it('shows current stock column after adding a variant', async () => {
  const mutateAsync = vi.fn().mockResolvedValue({ results: [mockVariants.results[0]], count: 1, next: null, previous: null })
  vi.mocked(useWarehouses).mockReturnValue(hookResult(mockWarehouses))
  vi.mocked(useAdjustStock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false } as never)
  vi.mocked(useSearchVariantStocks).mockReturnValue(searchMutationResult(mutateAsync))
  renderPage()

  const input = screen.getByPlaceholderText('Search by product name or SKU...')
  await userEvent.type(input, 'Shirt')
  await userEvent.keyboard('{Enter}')

  await userEvent.click(screen.getAllByRole('button', { name: /\+ add/i })[0])

  expect(screen.getByText('Current QTY')).toBeInTheDocument()
  expect(screen.getByText('50')).toBeInTheDocument()
})

it('shows correct After value for Add type', async () => {
  const mutateAsync = vi.fn().mockResolvedValue({ results: [mockVariants.results[0]], count: 1, next: null, previous: null })
  vi.mocked(useWarehouses).mockReturnValue(hookResult(mockWarehouses))
  vi.mocked(useAdjustStock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false } as never)
  vi.mocked(useSearchVariantStocks).mockReturnValue(searchMutationResult(mutateAsync))
  renderPage()

  const input = screen.getByPlaceholderText('Search by product name or SKU...')
  await userEvent.type(input, 'Shirt')
  await userEvent.keyboard('{Enter}')
  await userEvent.click(screen.getAllByRole('button', { name: /\+ add/i })[0])

  const warehouseTriggers = screen.getAllByRole('combobox')
  await userEvent.click(warehouseTriggers[0])
  await userEvent.click(screen.getByRole('option', { name: /warehouse a/i }))

  const qtyInput = screen.getByRole('spinbutton')
  await userEvent.type(qtyInput, '10')

  expect(screen.getByText('60')).toBeInTheDocument()
})

it('shows correct After value for Set type', async () => {
  const mutateAsync = vi.fn().mockResolvedValue({ results: [mockVariants.results[0]], count: 1, next: null, previous: null })
  vi.mocked(useWarehouses).mockReturnValue(hookResult(mockWarehouses))
  vi.mocked(useAdjustStock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false } as never)
  vi.mocked(useSearchVariantStocks).mockReturnValue(searchMutationResult(mutateAsync))
  renderPage()

  const input = screen.getByPlaceholderText('Search by product name or SKU...')
  await userEvent.type(input, 'Shirt')
  await userEvent.keyboard('{Enter}')
  await userEvent.click(screen.getAllByRole('button', { name: /\+ add/i })[0])

  const triggers = screen.getAllByRole('combobox')
  await userEvent.click(triggers[0])
  await userEvent.click(screen.getByRole('option', { name: /warehouse a/i }))

  await userEvent.click(triggers[1])
  await userEvent.click(screen.getByRole('option', { name: /set/i }))

  const qtyInput = screen.getByRole('spinbutton')
  await userEvent.type(qtyInput, '30')

  expect(screen.getByText('30')).toBeInTheDocument()
})

it('shows correct After value for Remove type and highlights red when negative', async () => {
  const mutateAsync = vi.fn().mockResolvedValue({ results: [mockVariants.results[2]], count: 1, next: null, previous: null })
  vi.mocked(useWarehouses).mockReturnValue(hookResult(mockWarehouses))
  vi.mocked(useAdjustStock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false } as never)
  vi.mocked(useSearchVariantStocks).mockReturnValue(searchMutationResult(mutateAsync))
  renderPage()

  const input = screen.getByPlaceholderText('Search by product name or SKU...')
  await userEvent.type(input, 'Pants')
  await userEvent.keyboard('{Enter}')
  await userEvent.click(screen.getAllByRole('button', { name: /\+ add/i })[0])

  const triggers = screen.getAllByRole('combobox')
  await userEvent.click(triggers[0])
  await userEvent.click(screen.getByRole('option', { name: /warehouse a/i }))

  await userEvent.click(triggers[1])
  await userEvent.click(screen.getByRole('option', { name: /remove/i }))

  const qtyInput = screen.getByRole('spinbutton')
  await userEvent.type(qtyInput, '30')

  const afterCell = screen.getByText('0')
  expect(afterCell).toBeInTheDocument()
  expect(afterCell).toHaveClass('text-red-600')
})
