import { render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { vi, it, expect, beforeEach } from 'vitest'
import type { useAuth } from '../../../contexts/AuthContext'
import type { usePurchaseOrderSummary, usePurchaseOrdersFiltered } from '../../../hooks/api/usePurchasing'
import { queryPending, querySuccess } from '../../../test/queryHookFixtures'
import type { PaginatedResponse } from '../../../types/inventory'
import type { PurchaseOrder, PurchaseOrderSummary } from '../../../types/purchasing'
import PurchaseOrdersPage from '../PurchaseOrdersPage'

const mockNavigate = vi.fn()
let isStaff = false

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom')
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  }
})

const mockUsePurchaseOrdersFiltered = vi.fn()
const mockUsePurchaseOrderSummary = vi.fn()

vi.mock('../../../hooks/api/usePurchasing', () => ({
  usePurchaseOrdersFiltered: (...args: unknown[]) => mockUsePurchaseOrdersFiltered(...args),
  usePurchaseOrderSummary: (...args: unknown[]) => mockUsePurchaseOrderSummary(...args),
  useCreatePurchaseOrder: () => ({ mutate: () => {}, isPending: false }),
  useReplenishment: () => ({ data: { results: [] } }),
}))

vi.mock('../../../hooks/api/inventory', () => ({
  useWarehouses: () => ({ data: [] }),
  useProductVariants: () => ({ data: [] }),
}))

vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: (): ReturnType<typeof useAuth> => ({
    user: {
      id: 1, username: 'operator', email: '', is_staff: isStaff,
      company_id: 'c1', company_name: 'Test Co', role: null,
    },
    tokens: null,
    isLoading: false,
    login: vi.fn(),
    logout: vi.fn(),
    refreshUser: vi.fn(),
  }),
}))

function makeData(): PaginatedResponse<PurchaseOrder> {
  return {
    count: 5,
    next: null,
    previous: null,
    results: [
      {
        id: 'po1',
        company: 'c1',
        warehouse: 'w1',
        warehouse_name: 'Main WH',
        company_name: 'Test Co',
        purchase_order_number: 'PO-2026-001',
        status: 'ORDERED',
        supplier_name: 'Test Supplier',
        supplier_id: null,
        forwarder_name: 'Test Forwarder',
        shop_services: null,
        commission_fee_pct: null,
        commission_fee: null,
        commission_fee_rmb: null,
        delivery_fee: null,
        delivery_fee_idr: 675000,
        currency: 'CNY',
        exchange_rate: '2250.000',
        cbm: '1.500',
        weight: null,
        shipping_fee_per_cbm: null,
        shipping_fee: null,
        total_ordered_qty: 10,
        total_received_qty: 0,
        total_item_amount: 4950000,
        total_order_amount: null,
        total_amount: 5000000,
        procure_amount: null,
        refund_amount: null,
        cost_ratio_cogs: 12.5,
        shipping_per_qty: 25000,
        invoice_number: 'INV-001',
        invoice_date: '2026-05-01',
        delivery_order_number: null,
        delivery_date: null,
        forecast_delivery_date: '2026-08-01',
        forecast_cbm: null,
        forecast_shipping_fee: null,
        forecast_shipping_fee_per_cbm: null,
        purchase_order_invoice_file: null,
        delivery_order_file: null,
        delivery_order_invoice_file: null,
        packing_list_file: null,
        note: null,
        has_discount: false,
        editable_fields: { header: [], order_detail: [] },
        next_status: null,
        status_history: [],
        cdate: '2026-05-01T00:00:00Z',
        udate: '2026-05-01T00:00:00Z',
      },
    ],
  }
}

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <PurchaseOrdersPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  isStaff = false
})

it('renders page size selector with default "10 / page"', async () => {
  mockUsePurchaseOrdersFiltered.mockReturnValue({ data: makeData(), isLoading: false, isError: false, error: null, refetch: vi.fn() })
  mockUsePurchaseOrderSummary.mockReturnValue({ data: undefined })
  renderPage()
  expect(await screen.findByText('10 / page')).toBeInTheDocument()
})

it('shows error state when purchase orders fetch fails', async () => {
  mockUsePurchaseOrdersFiltered.mockReturnValue({ data: undefined, isLoading: false, isError: true, error: { status: 500, message: 'Server error' }, refetch: vi.fn() })
  mockUsePurchaseOrderSummary.mockReturnValue({ data: undefined })
  renderPage()
  expect(await screen.findByText('Server error')).toBeInTheDocument()
})

it('renders summary card when summary data has upcoming_count > 0', async () => {
  mockUsePurchaseOrdersFiltered.mockReturnValue({ data: makeData(), isLoading: false, isError: false, error: null, refetch: vi.fn() })
  mockUsePurchaseOrderSummary.mockReturnValue({
    data: {
      upcoming_count: 3,
      upcoming_total_amount: 15000000,
      upcoming_total_item_amount: 12000000,
      upcoming_procure_amount: 13000000,
    },
  })
  renderPage()
  expect(await screen.findByText('Upcoming POs')).toBeInTheDocument()
  expect(await screen.findByText('3')).toBeInTheDocument()
  expect(await screen.findByText('Total Upcoming Value')).toBeInTheDocument()
})

it('summary card is hidden when upcoming_count == 0', async () => {
  mockUsePurchaseOrdersFiltered.mockReturnValue({ data: makeData(), isLoading: false, isError: false, error: null, refetch: vi.fn() })
  mockUsePurchaseOrderSummary.mockReturnValue({
    data: {
      upcoming_count: 0,
      upcoming_total_amount: 0,
      upcoming_total_item_amount: 0,
      upcoming_procure_amount: 0,
    },
  })
  renderPage()
  expect(screen.queryByText('Upcoming POs')).not.toBeInTheDocument()
})

it('clicking Invoice Date column header toggles ordering', async () => {
  mockUsePurchaseOrdersFiltered.mockReturnValue({ data: makeData(), isLoading: false, isError: false, error: null, refetch: vi.fn() })
  mockUsePurchaseOrderSummary.mockReturnValue({ data: undefined })
  renderPage()

  const invoiceDateHeader = await screen.findByText('Invoice Date')
  fireEvent.click(invoiceDateHeader)

  expect(mockUsePurchaseOrdersFiltered).toHaveBeenLastCalledWith(
    expect.objectContaining({ ordering: '-invoice_date' }),
    expect.objectContaining({ enabled: true }),
  )
})

it('renders Created Date column header', async () => {
  mockUsePurchaseOrdersFiltered.mockReturnValue({ data: makeData(), isLoading: false, isError: false, error: null, refetch: vi.fn() })
  mockUsePurchaseOrderSummary.mockReturnValue({ data: undefined })
  renderPage()
  expect(await screen.findByText('Created Date')).toBeInTheDocument()
})

it('clicking a table row navigates to the PO detail page', async () => {
  mockUsePurchaseOrdersFiltered.mockReturnValue({ data: makeData(), isLoading: false, isError: false, error: null, refetch: vi.fn() })
  mockUsePurchaseOrderSummary.mockReturnValue({ data: undefined })
  renderPage()

  const searchInput = screen.getByPlaceholderText('Search PO#, Invoice#, DO#...')
  fireEvent.change(searchInput, { target: { value: 'PO-2026' } })
  fireEvent.keyDown(searchInput, { key: 'Enter' })

  const row = await screen.findByText('PO-2026-001')
  fireEvent.click(row)

  expect(mockNavigate).toHaveBeenCalledWith('/purchasing/orders/po1')
})

it('loads data immediately on mount without requiring a search trigger', async () => {
  mockUsePurchaseOrdersFiltered.mockReturnValue({ data: makeData(), isLoading: false, isError: false, error: null, refetch: vi.fn() })
  mockUsePurchaseOrderSummary.mockReturnValue({ data: undefined })
  renderPage()
  expect(mockUsePurchaseOrdersFiltered).toHaveBeenCalledWith(
    expect.objectContaining({ ordering: '-delivery_date' }),
    expect.objectContaining({ enabled: true }),
  )
})

it('applies the selected status and search from the first page', async () => {
  const user = userEvent.setup()
  const orders = makeData()
  const filteredOrders: typeof usePurchaseOrdersFiltered = ({ status }) => querySuccess(
    status === 'SHIPPED' ? { ...orders, count: 0, results: [] } : { ...orders, count: 24 },
  )
  mockUsePurchaseOrdersFiltered.mockImplementation(filteredOrders)
  mockUsePurchaseOrderSummary.mockReturnValue(queryPending<PurchaseOrderSummary>() satisfies ReturnType<typeof usePurchaseOrderSummary>)
  renderPage()

  await user.click(screen.getByRole('button', { name: 'Next' }))
  expect(screen.getByText('Page 2 of 3')).toBeInTheDocument()
  const statusFilter = screen.getAllByRole('combobox').find(combo => combo.textContent === 'All Status')!
  await user.click(statusFilter)
  await user.click(await screen.findByRole('option', { name: 'SHIPPED' }))
  await user.type(screen.getByPlaceholderText('Search PO#, Invoice#, DO#...'), 'INV-208')
  expect(screen.getByText('PO-2026-001')).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Apply' }))
  expect(screen.getByText('No purchase orders found')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled()
  expect(mockUsePurchaseOrdersFiltered).toHaveBeenLastCalledWith(
    expect.objectContaining({ page: 1, status: 'SHIPPED', search: 'INV-208' }),
    { enabled: true },
  )
})

it('lets staff start a new purchase order', async () => {
  isStaff = true
  mockUsePurchaseOrdersFiltered.mockReturnValue(querySuccess(makeData()) satisfies ReturnType<typeof usePurchaseOrdersFiltered>)
  mockUsePurchaseOrderSummary.mockReturnValue(queryPending<PurchaseOrderSummary>() satisfies ReturnType<typeof usePurchaseOrderSummary>)
  renderPage()

  await userEvent.click(screen.getByRole('button', { name: 'New PO' }))

  expect(mockNavigate).toHaveBeenCalledWith('/purchasing/orders/new')
})
