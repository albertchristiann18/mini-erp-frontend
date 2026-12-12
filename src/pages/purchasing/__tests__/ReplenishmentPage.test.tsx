import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { vi, it, expect, beforeEach } from 'vitest'
import { toast } from 'sonner'
import ReplenishmentPage from '../ReplenishmentPage'

const mockMutateAsync = vi.fn()
const mockUseReplenishmentImpl = vi.fn()

vi.mock('../../../hooks/api/usePurchasing', () => ({
  useReplenishment: (...args: unknown[]) => mockUseReplenishmentImpl(...args),
  useCreatePurchaseOrder: () => ({
    mutateAsync: mockMutateAsync,
    isPending: false,
  }),
}))

mockUseReplenishmentImpl.mockReturnValue({
  data: {
    results: [
      {
        variant_id: 'v1',
        sku_variant_code: 'SKU-RED-M',
        variant_name: 'Red / M',
        product_name: 'T-Shirt',
        stock_on_hand: 20,
        incoming_qty: 5,
        avg_sales_7d: 3.0,
        avg_sales_30d: 2.5,
      },
    ],
  },
  isLoading: false,
  isError: false,
  error: null,
  refetch: vi.fn(),
})

vi.mock('../../../hooks/api/inventory', () => ({
  useWarehouses: () => ({
    data: { results: [{ id: 'w1', name: 'Warehouse A' }] },
    isLoading: false,
  }),
}))

vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { company_id: 'c1' } }),
}))

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

beforeEach(() => vi.clearAllMocks())

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <Routes>
          <Route path="/" element={<ReplenishmentPage />} />
          <Route path="/purchasing/orders" element={<h1>Purchase Orders</h1>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

it('renders Replenishment Planning heading', () => {
  renderPage()
  expect(screen.getByText('Replenishment Planning')).toBeInTheDocument()
})

it('renders product name T-Shirt in the table', () => {
  renderPage()
  expect(screen.getByText('T-Shirt')).toBeInTheDocument()
})

it('renders avg sales 2.5 for 30d default', () => {
  renderPage()
  expect(screen.getByText('2.5')).toBeInTheDocument()
})

it('computes suggestion_qty as 50', () => {
  renderPage()
  expect(screen.getByText('50')).toBeInTheDocument()
})

it('Create Draft PO button starts disabled', () => {
  renderPage()
  expect(screen.getByRole('button', { name: 'Create Draft PO' })).toBeDisabled()
})

it('button becomes enabled after setting order qty', async () => {
  renderPage()
  const user = userEvent.setup()
  const orderQtyInput = screen.getByPlaceholderText('50')
  await user.clear(orderQtyInput)
  await user.type(orderQtyInput, '10')
  expect(screen.getByRole('button', { name: 'Create Draft PO' })).toBeEnabled()
})

it('shows error state when replenishment fetch fails', async () => {
  mockUseReplenishmentImpl.mockReturnValueOnce({ data: undefined, isLoading: false, isError: true, error: { status: 500, message: 'Server error' }, refetch: vi.fn() })
  renderPage()
  expect(await screen.findByText('Server error')).toBeInTheDocument()
})

it('recalculates suggestions for the short sales window and respects a selected warehouse', async () => {
  const user = userEvent.setup()
  renderPage()

  await user.click(screen.getByRole('combobox'))
  await user.click(await screen.findByRole('option', { name: 'Warehouse A' }))
  expect(mockUseReplenishmentImpl).toHaveBeenLastCalledWith('w1')
  await user.click(screen.getByRole('button', { name: '7d' }))

  const row = within(screen.getByRole('row', { name: /T-Shirt/ }))
  expect(row.getByRole('cell', { name: '3.0' })).toBeInTheDocument()
  expect(row.getByPlaceholderText('65')).toBeInTheDocument()
})

it('preserves entered quantities after failure and opens purchase orders after creating a draft', async () => {
  const user = userEvent.setup()
  mockMutateAsync.mockRejectedValueOnce({ status: 503, message: 'Warehouse unavailable' })
    .mockResolvedValueOnce({ id: 'draft-1' })
  renderPage()
  const row = within(screen.getByRole('row', { name: /T-Shirt/ }))
  await user.type(row.getByPlaceholderText('50'), '3')
  await user.type(row.getByPlaceholderText('0'), '10')
  expect(row.getByRole('cell', { name: 'Rp 75.900' })).toBeInTheDocument()

  const create = screen.getByRole('button', { name: 'Create Draft PO' })
  await user.click(create)
  expect(toast.error).toHaveBeenCalledWith('Failed to create draft PO')
  expect(row.getByPlaceholderText('50')).toHaveValue(3)
  expect(row.getByPlaceholderText('0')).toHaveValue(10)

  await user.click(create)
  expect(await screen.findByRole('heading', { name: 'Purchase Orders' })).toBeInTheDocument()
  expect(mockMutateAsync).toHaveBeenLastCalledWith({
    warehouse_id: 'w1', company_id: 'c1', exchange_rate: '2200', currency: 'CNY',
    order_details: [{ product_variant_id: 'v1', ordered_qty: 3, unit_price_foreign: 10 }],
  })
})
