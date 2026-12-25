import { render, screen, fireEvent } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { vi, it, expect } from 'vitest'
import InventoryDashboardPage from '../InventoryDashboardPage'
import type { ApiError } from '../../../lib/errors'

vi.mock('../../../hooks/api/inventory', () => ({
  useInventorySummary: vi.fn(),
  useAvgSales: vi.fn(),
}))

import { useInventorySummary, useAvgSales } from '../../../hooks/api/inventory'

const mockWarehouses = [
  { id: 'w1', name: 'Gudang A' },
  { id: 'w2', name: 'Gudang B' },
]

const mockProducts = [
  {
    product_id: 'p1',
    product_name: 'T-Shirt',
    sku_code: 'TSH-001',
    photo_url: null,
    variants: [
      {
        variant_id: 'v1',
        sku_variant_code: 'TSH-001-BLK-M',
        variant_name: 'Black / M',
        variant_values: { color: 'Black', size: 'M' },
        total_qty: 10,
        warehouse_stocks: { w1: 6, w2: 4 },
        current_cogs: 50000,
        unit_stock_cost: '50000.00',
        stock_cost_total: '500000.00',
        base_price: 100000,
      },
      {
        variant_id: 'v2',
        sku_variant_code: 'TSH-001-WHT-L',
        variant_name: 'White / L',
        variant_values: { color: 'White', size: 'L' },
        total_qty: 0,
        warehouse_stocks: { w1: 0, w2: 0 },
        current_cogs: 45000,
        unit_stock_cost: '45000.00',
        stock_cost_total: '0.00',
        base_price: 95000,
      },
    ],
  },
  {
    product_id: 'p2',
    product_name: 'Jeans',
    sku_code: 'JNS-002',
    photo_url: null,
    variants: [
      {
        variant_id: 'v3',
        sku_variant_code: 'JNS-002-BLU-32',
        variant_name: 'Blue / 32',
        variant_values: { color: 'Blue', size: '32' },
        total_qty: 200,
        warehouse_stocks: { w1: 200, w2: 0 },
        current_cogs: 120000,
        unit_stock_cost: '120000.00',
        stock_cost_total: '24000000.00',
        base_price: 250000,
      },
    ],
  },
]

const manyProducts = Array.from({ length: 6 }, (_, i) => ({
  product_id: `p${i + 1}`,
  product_name: `Product ${i + 1}`,
  sku_code: `SKU-${String(i + 1).padStart(3, '0')}`,
  photo_url: null,
  variants: [
    {
      variant_id: `v${i + 1}`,
      sku_variant_code: `SKU-${String(i + 1).padStart(3, '0')}-VAR`,
      variant_name: `Variant ${i + 1}`,
      variant_values: {},
      total_qty: 10,
      warehouse_stocks: { w1: 5, w2: 5 },
      current_cogs: 50000,
      unit_stock_cost: '50000.00',
      stock_cost_total: '500000.00',
      base_price: 100000,
    },
  ],
}))

const mockSummaryData = {
  warehouses: mockWarehouses,
  products: mockProducts,
  summary: {
    total_cogs_stock: 20500000,
    total_selling_price: 40000000,
    total_products: 2,
    total_variants: 3,
  },
}

const mockSummaryMany = {
  warehouses: mockWarehouses,
  products: manyProducts,
  summary: {
    total_cogs_stock: 3000000,
    total_selling_price: 6000000,
    total_products: 6,
    total_variants: 6,
  },
}

const mockAvgSalesData = {
  days: 30,
  date_from: '2026-04-28',
  results: [
    { variant_id: 'v1', sku_variant_code: 'TSH-001-BLK-M', variant_name: 'Black / M', avg_sales_per_day: 0.5, total_qty_sold: 15, days: 30 },
    { variant_id: 'v3', sku_variant_code: 'JNS-002-BLU-32', variant_name: 'Blue / 32', avg_sales_per_day: 0.1, total_qty_sold: 3, days: 30 },
  ],
}

const mockAvgSalesMany = {
  days: 30,
  date_from: '2026-04-28',
  results: manyProducts.map((p) => ({
    variant_id: p.variants[0].variant_id,
    sku_variant_code: p.variants[0].sku_variant_code,
    variant_name: p.variants[0].variant_name,
    avg_sales_per_day: 0.1,
    total_qty_sold: 3,
    days: 30,
  })),
}

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={qc}>
      <InventoryDashboardPage />
    </QueryClientProvider>,
  )
}

function submitSearch(term: string) {
  const input = screen.getByPlaceholderText('Search product or SKU...')
  fireEvent.change(input, { target: { value: term } })
  fireEvent.keyDown(input, { key: 'Enter' })
}

const hookResult = (data: unknown) => ({ data, isLoading: false, isError: false, error: null, refetch: vi.fn() }) as never

it('shows summary cards on mount without any search', () => {
  vi.mocked(useInventorySummary).mockReturnValue(hookResult(mockSummaryData))
  vi.mocked(useAvgSales).mockReturnValue(hookResult(mockAvgSalesData))
  renderPage()
  expect(screen.getByText('Total COGS Stock')).toBeInTheDocument()
  expect(screen.getByText('Total Selling Price')).toBeInTheDocument()
  expect(screen.getByText('Products')).toBeInTheDocument()
  expect(screen.getByText('Variants')).toBeInTheDocument()
})

it('renders product name and sku_code on mount', () => {
  vi.mocked(useInventorySummary).mockReturnValue(hookResult(mockSummaryData))
  vi.mocked(useAvgSales).mockReturnValue(hookResult(mockAvgSalesData))
  renderPage()
  expect(screen.getByText('T-Shirt')).toBeInTheDocument()
  expect(screen.getByText('TSH-001')).toBeInTheDocument()
  expect(screen.getByText('Jeans')).toBeInTheDocument()
  expect(screen.getByText('JNS-002')).toBeInTheDocument()
})

it('renders variant sku_variant_code on mount', () => {
  vi.mocked(useInventorySummary).mockReturnValue(hookResult(mockSummaryData))
  vi.mocked(useAvgSales).mockReturnValue(hookResult(mockAvgSalesData))
  renderPage()
  expect(screen.getByText('TSH-001-BLK-M')).toBeInTheDocument()
  expect(screen.getByText('TSH-001-WHT-L')).toBeInTheDocument()
  expect(screen.getByText('JNS-002-BLU-32')).toBeInTheDocument()
})

it('products sorted by total qty descending on initial load', () => {
  vi.mocked(useInventorySummary).mockReturnValue(hookResult(mockSummaryData))
  vi.mocked(useAvgSales).mockReturnValue(hookResult(mockAvgSalesData))
  renderPage()
  const productNames = screen.getAllByText(/Jeans|T-Shirt/)
  expect(productNames[0]).toHaveTextContent('Jeans')
  expect(productNames[1]).toHaveTextContent('T-Shirt')
})

it('shows OOS badge on mount without needing to search', () => {
  vi.mocked(useInventorySummary).mockReturnValue(hookResult(mockSummaryData))
  vi.mocked(useAvgSales).mockReturnValue(hookResult(mockAvgSalesData))
  renderPage()
  const oosBadges = screen.getAllByText('OOS')
  expect(oosBadges.length).toBe(1)
})

it('shows Overstock badge on mount without needing to search', () => {
  vi.mocked(useInventorySummary).mockReturnValue(hookResult(mockSummaryData))
  vi.mocked(useAvgSales).mockReturnValue(hookResult(mockAvgSalesData))
  renderPage()
  const overstockBadges = screen.getAllByText('Overstock')
  expect(overstockBadges.length).toBe(1)
})

it('search filters products by name after submission', () => {
  vi.mocked(useInventorySummary).mockReturnValue(hookResult(mockSummaryData))
  vi.mocked(useAvgSales).mockReturnValue(hookResult(mockAvgSalesData))
  renderPage()
  submitSearch('jeans')
  expect(screen.getByText('Jeans')).toBeInTheDocument()
  expect(screen.queryByText('T-Shirt')).not.toBeInTheDocument()
})

it('search is case-insensitive', () => {
  vi.mocked(useInventorySummary).mockReturnValue(hookResult(mockSummaryData))
  vi.mocked(useAvgSales).mockReturnValue(hookResult(mockAvgSalesData))
  renderPage()
  submitSearch('JEANS')
  expect(screen.getByText('Jeans')).toBeInTheDocument()
})

it('filters products by SKU code after submission', () => {
  vi.mocked(useInventorySummary).mockReturnValue(hookResult(mockSummaryData))
  vi.mocked(useAvgSales).mockReturnValue(hookResult(mockAvgSalesData))
  renderPage()
  submitSearch('JNS-002')
  expect(screen.getByText('Jeans')).toBeInTheDocument()
  expect(screen.queryByText('T-Shirt')).not.toBeInTheDocument()
})

it('7d/30d toggle buttons are present and switch the active state', () => {
  vi.mocked(useInventorySummary).mockReturnValue(hookResult(mockSummaryData))
  vi.mocked(useAvgSales).mockReturnValue(hookResult(mockAvgSalesData))
  renderPage()
  const btn7d = screen.getByText('7d')
  const btn30d = screen.getByText('30d')
  expect(btn7d).toBeInTheDocument()
  expect(btn30d).toBeInTheDocument()
  fireEvent.click(btn7d)
  expect(btn7d.className).toContain('bg-primary')
  fireEvent.click(btn30d)
  expect(btn30d.className).toContain('bg-primary')
})

it('shows pagination controls when there are more than 5 products', () => {
  vi.mocked(useInventorySummary).mockReturnValue(hookResult(mockSummaryMany))
  vi.mocked(useAvgSales).mockReturnValue(hookResult(mockAvgSalesMany))
  renderPage()
  const nextButton = screen.getByText('Next')
  const prevButton = screen.getByText('Previous')
  expect(nextButton).toBeInTheDocument()
  expect(prevButton).toBeInTheDocument()
  expect(screen.getByText(/Page 1 of 2/)).toBeInTheDocument()
  expect(screen.getByText('Product 1')).toBeInTheDocument()
  expect(screen.getByText('Product 5')).toBeInTheDocument()
  expect(screen.queryByText('Product 6')).not.toBeInTheDocument()
})

it('paginates to page 2 and shows remaining products', () => {
  vi.mocked(useInventorySummary).mockReturnValue(hookResult(mockSummaryMany))
  vi.mocked(useAvgSales).mockReturnValue(hookResult(mockAvgSalesMany))
  renderPage()
  fireEvent.click(screen.getByText('Next'))
  expect(screen.getByText(/Page 2 of 2/)).toBeInTheDocument()
  expect(screen.queryByText('Product 1')).not.toBeInTheDocument()
  expect(screen.getByText('Product 6')).toBeInTheDocument()
})

it('shows error state with message and retry button when inventory summary fetch fails', () => {
  const mockRefetch = vi.fn()
  const apiError: ApiError = { status: 500, message: 'Server error' }
  vi.mocked(useInventorySummary).mockReturnValue({
    data: undefined,
    isLoading: false,
    isError: true,
    error: apiError,
    refetch: mockRefetch,
  } as never)
  vi.mocked(useAvgSales).mockReturnValue(hookResult(undefined))
  renderPage()
  expect(screen.getByRole('alert')).toBeInTheDocument()
  expect(screen.getByText('Server error')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument()
})

it('shows cost, cost total and margin from the stock cost, not current_cogs', () => {
  const variant = { ...mockProducts[0].variants[0], current_cogs: 0, unit_stock_cost: '62500.00', stock_cost_total: '612345.00' }
  const empty = { ...mockProducts[0].variants[1], current_cogs: 45000, unit_stock_cost: '0.00', stock_cost_total: '0.00' }
  vi.mocked(useInventorySummary).mockReturnValue(hookResult({
    ...mockSummaryData, products: [{ ...mockProducts[0], variants: [variant, empty] }],
  }))
  vi.mocked(useAvgSales).mockReturnValue(hookResult(mockAvgSalesData))
  renderPage()

  expect(screen.getByRole('row', { name: /TSH-001-BLK-M/ })).toHaveTextContent(/62\.500.*100\.000.*37\.5%.*612\.345/)
  const emptyRow = screen.getByRole('row', { name: /TSH-001-WHT-L/ })
  expect(emptyRow).not.toHaveTextContent('45.000')
  expect(emptyRow).not.toHaveTextContent('%')
})
