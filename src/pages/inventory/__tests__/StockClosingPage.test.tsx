import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, vi, it, expect } from 'vitest'
import { getStockClosingReport, getStockMovements } from '../../../api/inventory'
import { useWarehouses } from '../../../hooks/api/inventory'
import StockClosingPage from '../StockClosingPage'

vi.mock('../../../api/inventory', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../../api/inventory')>(),
  getStockClosingReport: vi.fn(),
  getStockMovements: vi.fn(),
}))

vi.mock('../../../hooks/api/inventory/warehouses', () => ({
  useWarehouses: vi.fn(),
}))

const mockWarehouses = {
  results: [
    { id: 'w1', name: 'Warehouse A', company: 'c1', address: '', is_active: true, cdate: '', udate: '' },
    { id: 'w2', name: 'Warehouse B', company: 'c1', address: '', is_active: true, cdate: '', udate: '' },
  ],
  count: 2, next: null, previous: null,
}

const allWarehouseRow = {
  variant_id: 'v1',
  sku_variant_code: 'SKU-123',
  variant_name: 'Blue / M',
  beginning_qty: 40,
  in_qty: 10,
  out_qty: 3,
  adj_qty: -2,
  after_qty: 45,
}

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={qc}>
      <StockClosingPage />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.mocked(getStockClosingReport).mockReset().mockResolvedValue([allWarehouseRow])
  vi.mocked(getStockMovements).mockReset().mockResolvedValue({
    results: [], count: 0, next: null, previous: null,
  })
  vi.mocked(useWarehouses).mockReturnValue({ data: mockWarehouses } as ReturnType<typeof useWarehouses>)
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('shows the reported opening and closing quantities for All Warehouses', async () => {
  renderPage()

  const row = await screen.findByRole('row', { name: /Blue \/ M/ })
  expect(within(row).getAllByRole('cell').map(cell => cell.textContent)).toEqual([
    'Blue / M', '40', '+10', '-3', '-2', '45',
  ])
  expect(getStockMovements).not.toHaveBeenCalled()
})

it('requests the selected month and warehouse and displays its report', async () => {
  vi.mocked(getStockClosingReport).mockImplementation(async (_month, warehouse) =>
    warehouse === 'w2'
      ? [{ ...allWarehouseRow, variant_name: 'Red / L', beginning_qty: 0, after_qty: 5 }]
      : [allWarehouseRow],
  )
  renderPage()
  await screen.findByText('Blue / M')

  fireEvent.change(screen.getByLabelText('Report month'), { target: { value: '2026-05' } })
  await userEvent.click(screen.getByRole('combobox'))
  await userEvent.click(await screen.findByRole('option', { name: 'Warehouse B' }))

  const row = await screen.findByRole('row', { name: /Red \/ L/ })
  expect(getStockClosingReport).toHaveBeenLastCalledWith('2026-05', 'w2')
  expect(within(row).getAllByRole('cell').map(cell => cell.textContent)).toEqual([
    'Red / L', '0', '+10', '-3', '-2', '5',
  ])
})

it('offers retry and disables export until the report loads successfully', async () => {
  vi.mocked(getStockClosingReport).mockRejectedValueOnce({ status: 500, message: 'Could not load stock closing.' })
  renderPage()

  expect(await screen.findByRole('alert')).toHaveTextContent('Could not load stock closing.')
  expect(screen.getByRole('button', { name: 'Export CSV' })).toBeDisabled()
  await userEvent.click(screen.getByRole('button', { name: 'Retry' }))
  expect(await screen.findByText('Blue / M')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Export CSV' })).toBeEnabled()
})

it('disables export when the report has no rows', async () => {
  vi.mocked(getStockClosingReport).mockResolvedValueOnce([])
  renderPage()

  expect(await screen.findByText(/No stock movements for/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Export CSV' })).toBeDisabled()
})

it('exports the actual SKU, literal name, and the reported opening and closing quantities', async () => {
  vi.mocked(getStockClosingReport).mockResolvedValueOnce([
    { ...allWarehouseRow, sku_variant_code: '=SKU-123', variant_name: '+Blue, "M"' },
  ])
  const createObjectURL = vi.fn<(blob: Blob) => string>(() => 'blob:stock-closing')
  vi.stubGlobal('URL', Object.assign(class extends URL {}, { createObjectURL, revokeObjectURL: vi.fn() }))
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

  renderPage()
  await screen.findByText('+Blue, "M"')
  await userEvent.click(screen.getByRole('button', { name: 'Export CSV' }))

  const csv = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsText(createObjectURL.mock.calls[0][0])
  })
  expect(csv).toContain(`"'=SKU-123","'+Blue, ""M""",40,10,3,-2,45`)
})
