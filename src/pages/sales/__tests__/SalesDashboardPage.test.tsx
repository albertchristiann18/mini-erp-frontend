import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, vi, it, expect } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import SalesDashboardPage from '../SalesDashboardPage'
import type { ApiError } from '../../../lib/errors'
import { authSession, queryError, queryPending, querySuccess } from '../../../test/queryHookFixtures'
import type { AvgSalesResult, PaginatedResponse, ProductVariant } from '../../../types/inventory'
import type { SalesOrder } from '../../../types/sales'
import { salesOrderFixture } from '../../../test/salesOrderFixture'

vi.mock('../../../hooks/api/useSales', () => ({
  useSalesOrdersFiltered: vi.fn(),
}))

vi.mock('../../../hooks/api/inventory', () => ({
  useAvgSales: vi.fn(),
  useAllVariants: vi.fn(),
}))

vi.mock('../../../contexts/AuthContext', () => ({ useAuth: vi.fn() }))

function signInAs(role: string | null) {
  const session = authSession(true)
  vi.mocked(useAuth).mockReturnValue({ ...session, user: session.user && { ...session.user, role } })
}

beforeEach(() => signInAs(null))

import { useSalesOrdersFiltered } from '../../../hooks/api/useSales'
import { useAvgSales, useAllVariants } from '../../../hooks/api/inventory'

const mockOrders: SalesOrder[] = [
  salesOrderFixture,
  {
    ...salesOrderFixture,
    id: 'o2', order_number: 'ORD-002', status: 'COMPLETED',
    platform: 'TIKTOK', order_date: '2026-05-02T00:00:00Z',
  },
  {
    ...salesOrderFixture,
    id: 'o3', order_number: 'ORD-003', status: 'CANCELLED',
    platform: 'SHOPEE', order_date: '2026-05-03T00:00:00Z',
  },
]

const mockVariantsData: PaginatedResponse<ProductVariant> = {
  results: [{
    id: 'v1', sku_variant_code: 'SKU-001-M', name: 'Blue / M', product_name: 'Test Product',
    product: 'product-1', company: 'co1', sku: 'SKU-001', product_supplier_link: null,
    product_photo_url: null, photo_url: null, base_price: 100000, total_available_qty: 1,
    total_incoming_qty: 0, is_active: true, cdate: '', udate: '',
  }],
  count: 1, next: null, previous: null,
}

const mockAvgSalesData = {
  days: 30,
  date_from: '2026-04-27',
  results: [
    {
      variant_id: 'v1', sku_variant_code: 'SKU-001-M',
      variant_name: 'Blue / M', avg_sales_per_day: 2.5,
      total_qty_sold: 75, days: 30,
    },
  ],
}

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <Routes>
          <Route path="/" element={<SalesDashboardPage />} />
          <Route path="/finance/shopee-uploads" element={<h1>Shopee uploads</h1>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const hookResult = (data: unknown) => ({ data, isLoading: false }) as never

it('renders "Sales Dashboard" heading', () => {
  vi.mocked(useSalesOrdersFiltered).mockReturnValue(hookResult({ results: [], count: 0, next: null, previous: null }))
  vi.mocked(useAvgSales).mockReturnValue(hookResult(null))
  vi.mocked(useAllVariants).mockReturnValue(hookResult(null))
  renderPage()
  expect(screen.getByText('Sales Dashboard')).toBeInTheDocument()
})

it('renders total orders stat (3)', () => {
  vi.mocked(useSalesOrdersFiltered).mockImplementation(() => hookResult({ results: mockOrders, count: 3, next: null, previous: null }))
  vi.mocked(useAvgSales).mockReturnValue(hookResult(null))
  vi.mocked(useAllVariants).mockReturnValue(hookResult(null))
  renderPage()
  expect(screen.getByText('3')).toBeInTheDocument()
})

it('renders cancellation rate (33.3%)', () => {
  vi.mocked(useSalesOrdersFiltered).mockImplementation(() => hookResult({ results: mockOrders, count: 3, next: null, previous: null }))
  vi.mocked(useAvgSales).mockReturnValue(hookResult(null))
  vi.mocked(useAllVariants).mockReturnValue(hookResult(null))
  renderPage()
  expect(screen.getByText('33.3%')).toBeInTheDocument()
})

it('renders SKU code in SKU tab', async () => {
  vi.mocked(useSalesOrdersFiltered).mockImplementation(() => hookResult({ results: mockOrders, count: 3, next: null, previous: null }))
  vi.mocked(useAvgSales).mockReturnValue(hookResult(mockAvgSalesData))
  vi.mocked(useAllVariants).mockReturnValue(hookResult(mockVariantsData))
  renderPage()
  const skuTab = screen.getByText('SKU Performance')
  await userEvent.click(skuTab)
  expect(await screen.findByText('SKU-001-M')).toBeInTheDocument()
})

it('renders order number in Order List tab', () => {
  vi.mocked(useSalesOrdersFiltered).mockImplementation(() => hookResult({ results: mockOrders, count: 3, next: null, previous: null }))
  vi.mocked(useAvgSales).mockReturnValue(hookResult(null))
  vi.mocked(useAllVariants).mockReturnValue(hookResult(null))
  renderPage()
  expect(screen.getByText('ORD-001')).toBeInTheDocument()
})

it('returns to the first page when narrowing the order list to a status and a platform', async () => {
  vi.mocked(useSalesOrdersFiltered).mockImplementation(params => {
    const results = mockOrders.filter(order =>
      (!params.status || params.status === order.status) &&
      (!params.platform || params.platform === order.platform),
    )
    return querySuccess({ results, count: params.status ? results.length : 21, next: null, previous: null })
  })
  vi.mocked(useAvgSales).mockReturnValue(queryPending())
  vi.mocked(useAllVariants).mockReturnValue(queryPending())
  renderPage()

  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: 'Next' }))
  expect(screen.getByText('Page 2 of 2')).toBeVisible()

  const [status, platform] = screen.getAllByRole('combobox')
  await user.click(status)
  await user.click(screen.getByRole('option', { name: 'COMPLETED' }))
  await user.click(platform)
  await user.click(screen.getByRole('option', { name: 'TikTok' }))

  expect(useSalesOrdersFiltered).toHaveBeenLastCalledWith(expect.objectContaining({
    page: 1, status: 'COMPLETED', platform: 'TIKTOK',
  }))
  expect(screen.getByText('ORD-002')).toBeVisible()
  expect(screen.queryByText('ORD-001')).not.toBeInTheDocument()
  expect(screen.queryByText('ORD-003')).not.toBeInTheDocument()
})

it('retries an unavailable SKU report and switches to a seven-day sales window', async () => {
  const retry = vi.fn()
  vi.mocked(useSalesOrdersFiltered).mockReturnValue(querySuccess({ results: [], count: 0, next: null, previous: null }))
  vi.mocked(useAllVariants).mockReturnValue(querySuccess(mockVariantsData))
  const unavailable = { name: 'ApiError', status: 503, message: 'SKU report unavailable' } satisfies ApiError & Error
  vi.mocked(useAvgSales).mockImplementation((_ids, days) => days === 30
    ? queryError<AvgSalesResult, typeof unavailable>(unavailable, retry)
    : querySuccess({
        ...mockAvgSalesData, days: 7,
        results: [{ ...mockAvgSalesData.results[0], days: 7, total_qty_sold: 14, avg_sales_per_day: 2 }],
      }),
  )
  renderPage()

  const user = userEvent.setup()
  expect(screen.getByText('No orders found.')).toBeVisible()
  await user.click(screen.getByRole('tab', { name: 'SKU Performance' }))
  expect(screen.getByRole('alert')).toHaveTextContent('SKU report unavailable')
  await user.click(screen.getByRole('button', { name: 'Retry' }))
  expect(retry).toHaveBeenCalledOnce()

  await user.click(screen.getByRole('button', { name: '7 days' }))
  expect(useAvgSales).toHaveBeenLastCalledWith(['v1'], 7)
  expect(screen.getByRole('columnheader', { name: 'Total Sold (7d)' })).toBeVisible()
  expect(screen.getByRole('row', { name: /SKU-001-M.*14.*2\.00/ })).toBeVisible()
  await user.click(screen.getByRole('button', { name: '30 days' }))
  expect(screen.getByRole('columnheader', { name: 'Total Sold (30d)' })).toBeVisible()
})

function serveOrders(results: SalesOrder[]) {
  vi.mocked(useSalesOrdersFiltered).mockReturnValue(querySuccess({ results, count: results.length, next: null, previous: null }))
  vi.mocked(useAvgSales).mockReturnValue(queryPending())
  vi.mocked(useAllVariants).mockReturnValue(queryPending())
}

it('adds decimal-string revenue as numbers and marks a loss', () => {
  serveOrders([
    { ...salesOrderFixture, net_revenue: '100000.00' },
    { ...salesOrderFixture, id: 'o2', order_number: 'ORD-002', net_revenue: '50000.00', gross_profit: '-9.00' },
  ])
  renderPage()

  expect(screen.getByText(/Rp\s150\.000/)).toBeInTheDocument()
  expect(screen.getByText(/-Rp\s9/)).toHaveClass('text-destructive')
  const column = screen.getAllByRole('columnheader').findIndex(h => h.textContent === 'COGS')
  const row = screen.getByRole('row', { name: /ORD-001/ })
  expect(within(row).getAllByRole('cell')[column]).toHaveTextContent(/^Rp\s60\.000$/)
})

it('shows a dash, not Manual, for an order without a platform', () => {
  serveOrders([{ ...salesOrderFixture, platform: null, sales_channel: null }])
  renderPage()

  const row = screen.getByRole('row', { name: /ORD-001/ })
  expect(row).toHaveTextContent('—')
  expect(row).not.toHaveTextContent('Manual')
})

it.each(['admin', 'finance'])('takes a %s user to the Shopee upload page', async role => {
  signInAs(role)
  serveOrders([])
  renderPage()

  await userEvent.click(screen.getByRole('link', { name: 'Import Shopee orders' }))

  expect(screen.getByRole('heading', { name: 'Shopee uploads' })).toBeInTheDocument()
})

it('hides the upload link from other roles', () => {
  signInAs('warehouse')
  serveOrders([])
  renderPage()

  expect(screen.queryByRole('link', { name: 'Import Shopee orders' })).not.toBeInTheDocument()
})
