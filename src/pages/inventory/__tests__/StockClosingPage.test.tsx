import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, vi, it, expect } from 'vitest'
import { getStockMovements } from '../../../api/inventory'
import type { PaginatedResponse, StockMovement } from '../../../types/inventory'
import StockClosingPage from '../StockClosingPage'

vi.mock('../../../api/inventory', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../../api/inventory')>(),
  getStockMovements: vi.fn(),
}))

vi.mock('../../../hooks/api/inventory/warehouses', () => ({
  useWarehouses: vi.fn(),
}))

import { useWarehouses } from '../../../hooks/api/inventory'

const mockWarehouses = {
  results: [
    { id: 'w1', name: 'Warehouse A', company: 'c1', address: '', is_active: true, cdate: '', udate: '' },
  ],
  count: 1, next: null, previous: null,
}

const mockStockData: PaginatedResponse<StockMovement> = {
  results: [
    {
      id: 'm1', company: 'c1', product_variant: 'v1',
      product_variant_name: 'Blue / M', warehouse: 'w1', warehouse_name: 'Warehouse A',
      movement_type: 'INBOUND', quantity: 10, balance_before: 0, balance_after: 10,
      reference_number: '', note: '', cdate: '2026-05-15T10:00:00Z',
    },
    {
      id: 'm2', company: 'c1', product_variant: 'v1',
      product_variant_name: 'Blue / M', warehouse: 'w1', warehouse_name: 'Warehouse A',
      movement_type: 'OUTBOUND', quantity: -3, balance_before: 10, balance_after: 7,
      reference_number: '', note: '', cdate: '2026-05-20T10:00:00Z',
    },
  ],
  count: 2, next: null, previous: null,
}

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={qc}>
      <StockClosingPage />
    </QueryClientProvider>,
  )
}

const hookResult = (data: unknown) => ({ data, isLoading: false }) as never

beforeEach(() => {
  vi.mocked(getStockMovements).mockReset().mockResolvedValue(mockStockData)
  vi.mocked(useWarehouses).mockReturnValue(hookResult(mockWarehouses))
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('renders "Stock Closing Report" heading', () => {
  renderPage()
  expect(screen.getByText('Stock Closing Report')).toBeInTheDocument()
})

it('renders variant name (Blue / M)', async () => {
  renderPage()
  expect(await screen.findByText('Blue / M')).toBeInTheDocument()
})

it('computes beginning correctly (0 = balance_before of first movement)', async () => {
  renderPage()
  await screen.findByText('Blue / M')
  const cells = screen.getAllByRole('cell')
  const beginningCell = cells[1]
  expect(beginningCell).toHaveTextContent('0')
})

it('computes in_qty correctly (10 = abs(INBOUND quantity))', async () => {
  renderPage()
  await screen.findByText('Blue / M')
  const cells = screen.getAllByRole('cell')
  const inCell = cells[2]
  expect(inCell).toHaveTextContent('+10')
})

it('computes out_qty correctly (3 = abs(OUTBOUND quantity))', async () => {
  renderPage()
  await screen.findByText('Blue / M')
  const cells = screen.getAllByRole('cell')
  const outCell = cells[3]
  expect(outCell).toHaveTextContent('-3')
})

it('computes after correctly (7 = balance_after of last movement)', async () => {
  renderPage()
  await screen.findByText('Blue / M')
  const cells = screen.getAllByRole('cell')
  const afterCell = cells[5]
  expect(afterCell).toHaveTextContent('7')
})

it('waits for the next page before showing totals and enabling export', async () => {
  let finishPage: ((page: PaginatedResponse<StockMovement>) => void) | undefined
  vi.mocked(getStockMovements)
    .mockResolvedValueOnce({ ...mockStockData, results: [mockStockData.results[1]], next: '?page=2' })
    .mockImplementationOnce(() => new Promise(resolve => { finishPage = resolve }))

  renderPage()

  await waitFor(() => expect(getStockMovements).toHaveBeenCalledWith(expect.objectContaining({ page: 2 })))
  expect(screen.getByRole('button', { name: 'Export CSV' })).toBeDisabled()
  expect(screen.queryByText('Blue / M')).toBeNull()

  finishPage?.({ ...mockStockData, results: [mockStockData.results[0]] })
  await screen.findByText('Blue / M')

  const cells = screen.getAllByRole('cell')
  expect(cells[1]).toHaveTextContent('0')
  expect(cells[2]).toHaveTextContent('+10')
  expect(cells[3]).toHaveTextContent('-3')
  expect(cells[5]).toHaveTextContent('7')
  expect(screen.getByRole('button', { name: 'Export CSV' })).toBeEnabled()
})

it('offers a retry and keeps export disabled when the next page fails', async () => {
  vi.mocked(getStockMovements)
    .mockResolvedValueOnce({ ...mockStockData, results: [mockStockData.results[1]], next: '?page=2' })
    .mockRejectedValueOnce({ status: 500, message: 'Could not load stock movements.' })

  renderPage()

  expect(await screen.findByRole('alert')).toHaveTextContent('Could not load stock movements.')
  expect(screen.getByRole('button', { name: 'Export CSV' })).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
  expect(await screen.findByText('Blue / M')).toBeInTheDocument()
})

it('exports quoted literal text and numeric quantities', async () => {
  vi.mocked(getStockMovements).mockResolvedValueOnce({
    ...mockStockData,
    results: [{ ...mockStockData.results[0], product_variant_name: '+Blue, "M"' }],
  })
  const createObjectURL = vi.fn<(blob: Blob) => string>(() => 'blob:stock-closing')
  vi.stubGlobal('URL', Object.assign(class extends URL {}, { createObjectURL, revokeObjectURL: vi.fn() }))
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

  renderPage()
  await screen.findByText('+Blue, "M"')
  fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }))

  const blob = createObjectURL.mock.calls[0][0]
  const csv = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsText(blob)
  })
  expect(csv).toContain(`"'+Blue, ""M""","'+Blue, ""M""",0,10,0,0,10`)
})
