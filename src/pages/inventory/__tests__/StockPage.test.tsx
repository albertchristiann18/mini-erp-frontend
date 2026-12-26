import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { vi, it, expect, beforeAll, afterEach } from 'vitest'
import StockPage from '../StockPage'

vi.mock('../../../hooks/api/inventory', () => ({
  useProductVariantStocks: vi.fn(),
  useWarehouses: vi.fn(),
  useAdjustStock: vi.fn(),
  useInventorySummary: vi.fn(() => ({ data: { products: [] } })),
  useProductVariants: vi.fn(),
  useAllVariants: vi.fn(),
}))

vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: vi.fn(),
}))

import { useProductVariantStocks, useWarehouses, useAdjustStock, useProductVariants, useAllVariants, useInventorySummary } from '../../../hooks/api/inventory'
import { useAuth } from '../../../contexts/AuthContext'

afterEach(() => { vi.useRealTimers() })

beforeAll(() => {
  if (!Element.prototype.hasPointerCapture) {
    Element.prototype.hasPointerCapture = vi.fn()
  }
  if (!Element.prototype.setPointerCapture) {
    Element.prototype.setPointerCapture = vi.fn()
  }
  if (!Element.prototype.releasePointerCapture) {
    Element.prototype.releasePointerCapture = vi.fn()
  }
  if (!Element.prototype.scrollIntoView) {
    Element.prototype.scrollIntoView = vi.fn()
  }
})

const mockAuth = { user: { is_staff: true }, isLoading: false }
const mockWarehouses = {
  results: [
    { id: 'w1', name: 'Warehouse A', company: 'c1', address: '', is_active: true, cdate: '', udate: '' },
    { id: 'w2', name: 'Warehouse B', company: 'c1', address: '', is_active: true, cdate: '', udate: '' },
  ],
  count: 2, next: null, previous: null,
}
const mockStockData = {
  results: [],
  count: 0, next: null, previous: null,
}
const mockProductVariants = {
  results: [],
  count: 0, next: null, previous: null,
}

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <StockPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const hookResult = (data: unknown) => ({ data, isLoading: false, isError: false, error: null, refetch: vi.fn() }) as never

it('renders "Bulk Update" button (not "Bulk Import")', () => {
  vi.mocked(useAuth).mockReturnValue(mockAuth as never)
  vi.mocked(useProductVariantStocks).mockReturnValue(hookResult(mockStockData))
  vi.mocked(useWarehouses).mockReturnValue(hookResult(mockWarehouses))
  vi.mocked(useAdjustStock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false } as never)
  vi.mocked(useProductVariants).mockReturnValue(hookResult(mockProductVariants))
  vi.mocked(useAllVariants).mockReturnValue(hookResult(mockProductVariants))
  renderPage()
  expect(screen.getByRole('button', { name: /bulk update/i })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /bulk import/i })).not.toBeInTheDocument()
})

const mockStockWithVariants = {
  results: [
    { id: 'v1', name: 'Red Shirt', sku_variant_code: 'RS-001', product: 'p1', product_name: 'Shirt', product_sku: 'SHT', category_name: 'Apparel', base_price: 100, total_available_qty: 10, physical_qty: 10, is_active: true },
    { id: 'v2', name: 'Blue Shirt', sku_variant_code: 'BS-002', product: 'p1', product_name: 'Shirt', product_sku: 'SHT', category_name: 'Apparel', base_price: 100, total_available_qty: 5, physical_qty: 5, is_active: true },
  ],
  count: 2, next: null, previous: null,
}

async function selectWarehouse(warehouseName: string) {
  const warehouseTrigger = screen.getByRole('combobox')
  await userEvent.click(warehouseTrigger)
  await userEvent.click(screen.getByRole('option', { name: new RegExp(`^${warehouseName}$`, 'i') }))
}

async function openBulkEditModal() {
  await selectWarehouse('Warehouse A')
  const checkboxes = screen.getAllByRole('checkbox')
  await userEvent.click(checkboxes[0])
  await userEvent.click(screen.getByRole('button', { name: /bulk edit stock/i }))
}

it('prefills the latest unit cost and saves an increase as a costed adjustment', async () => {
  vi.mocked(useAuth).mockReturnValue(mockAuth as never)
  vi.mocked(useProductVariantStocks).mockReturnValue(hookResult(mockStockWithVariants))
  vi.mocked(useWarehouses).mockReturnValue(hookResult(mockWarehouses))
  vi.mocked(useInventorySummary).mockReturnValueOnce(hookResult({
    products: [{ variants: [{ variant_id: 'v1', latest_layer_unit_cost: '20.25' }] }],
  })).mockReturnValue(hookResult({ products: [{ variants: [{ variant_id: 'v1', latest_layer_unit_cost: '20.25' }] }] }))
  const save = vi.fn().mockResolvedValue({ results: [{ variant_id: 'v1' }], errors: [], summary: { successful: 1, failed: 0 } })
  vi.mocked(useAdjustStock).mockReturnValue({ mutateAsync: save, isPending: false } as never)
  renderPage()

  await selectWarehouse('Warehouse A')
  const row = within(screen.getByText('RS-001').closest('tr')!)
  await userEvent.type(row.getByPlaceholderText('Qty'), '2')
  await userEvent.click(row.getByTitle('Add'))
  expect(row.getByLabelText('Unit Cost (IDR)')).toHaveValue(20.25)
  await userEvent.click(row.getByRole('button', { name: 'Save' }))

  expect(save).toHaveBeenCalledWith([{ variant_id: 'v1', warehouse_id: 'w1', type: 'add', qty: 2, unit_cost: '20.25' }])
})

it('BulkEditModal shows "Show ▼" toggle and the list is hidden by default', async () => {
  vi.mocked(useAuth).mockReturnValue(mockAuth as never)
  vi.mocked(useProductVariantStocks).mockReturnValue(hookResult(mockStockWithVariants))
  vi.mocked(useWarehouses).mockReturnValue(hookResult(mockWarehouses))
  vi.mocked(useAdjustStock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false } as never)
  vi.mocked(useProductVariants).mockReturnValue(hookResult(mockProductVariants))
  vi.mocked(useAllVariants).mockReturnValue(hookResult(mockProductVariants))
  renderPage()

  await openBulkEditModal()

  const dialog = screen.getByRole('dialog')
  const toggle = within(dialog).getByRole('button', { name: /show ▼/i })
  expect(toggle).toBeInTheDocument()
  expect(within(dialog).queryByText('RS-001')).not.toBeInTheDocument()
})

it('BulkEditModal clicking the toggle reveals the variant list with current stock', async () => {
  vi.mocked(useAuth).mockReturnValue(mockAuth as never)
  vi.mocked(useProductVariantStocks).mockReturnValue(hookResult(mockStockWithVariants))
  vi.mocked(useWarehouses).mockReturnValue(hookResult(mockWarehouses))
  vi.mocked(useAdjustStock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false } as never)
  vi.mocked(useProductVariants).mockReturnValue(hookResult(mockProductVariants))
  vi.mocked(useAllVariants).mockReturnValue(hookResult(mockProductVariants))
  renderPage()

  await openBulkEditModal()

  const dialog = screen.getByRole('dialog')
  const toggle = within(dialog).getByRole('button', { name: /show ▼/i })
  await userEvent.click(toggle)

  expect(within(dialog).getByText('RS-001')).toBeInTheDocument()
  expect(within(dialog).getByText('BS-002')).toBeInTheDocument()
})

it('BulkEditModal when qty entered shows current → new stock arrows', async () => {
  vi.mocked(useAuth).mockReturnValue(mockAuth as never)
  vi.mocked(useProductVariantStocks).mockReturnValue(hookResult(mockStockWithVariants))
  vi.mocked(useWarehouses).mockReturnValue(hookResult(mockWarehouses))
  vi.mocked(useAdjustStock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false } as never)
  vi.mocked(useProductVariants).mockReturnValue(hookResult(mockProductVariants))
  vi.mocked(useAllVariants).mockReturnValue(hookResult(mockProductVariants))
  renderPage()

  await openBulkEditModal()

  const dialog = screen.getByRole('dialog')
  const toggle = within(dialog).getByRole('button', { name: /show ▼/i })
  await userEvent.click(toggle)

  const qtyInput = within(dialog).getByPlaceholderText('Enter quantity')
  await userEvent.type(qtyInput, '5')

  expect(within(dialog).getByText('15')).toBeInTheDocument()
})

it('BulkEditModal old standalone preview section is gone', async () => {
  vi.mocked(useAuth).mockReturnValue(mockAuth as never)
  vi.mocked(useProductVariantStocks).mockReturnValue(hookResult(mockStockWithVariants))
  vi.mocked(useWarehouses).mockReturnValue(hookResult(mockWarehouses))
  vi.mocked(useAdjustStock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false } as never)
  vi.mocked(useProductVariants).mockReturnValue(hookResult(mockProductVariants))
  vi.mocked(useAllVariants).mockReturnValue(hookResult(mockProductVariants))
  renderPage()

  await openBulkEditModal()

  const dialog = screen.getByRole('dialog')
  expect(within(dialog).queryByText(/^preview$/i)).not.toBeInTheDocument()
})

describe('inline +/−/= buttons', () => {
  function setupStockMocks() {
    vi.mocked(useAuth).mockReturnValue(mockAuth as never)
    vi.mocked(useProductVariantStocks).mockReturnValue(hookResult(mockStockWithVariants))
    vi.mocked(useWarehouses).mockReturnValue(hookResult(mockWarehouses))
    vi.mocked(useAdjustStock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false } as never)
    vi.mocked(useProductVariants).mockReturnValue(hookResult(mockProductVariants))
    vi.mocked(useAllVariants).mockReturnValue(hookResult(mockProductVariants))
  }

  // Helper: get the first variant row (scoped context)
  async function getFirstRow() {
    const row = screen.getByText('RS-001').closest('tr')!
    return { row, withinRow: within(row) }
  }

  it('"+" button locks type as "add" — only + button remains, others hidden', async () => {
    setupStockMocks()
    renderPage()
    await selectWarehouse('Warehouse A')

    const qtyInput = screen.getAllByPlaceholderText('Qty')[0]
    await userEvent.type(qtyInput, '5')

    const addBtn = screen.getAllByTitle('Add')[0]
    await userEvent.click(addBtn)

    const { withinRow } = await getFirstRow()
    expect(screen.getByText(/save all/i)).toBeInTheDocument()
    expect(withinRow.getByTitle('Add')).toBeInTheDocument()
    expect(withinRow.queryByTitle('Subtract')).not.toBeInTheDocument()
    expect(withinRow.queryByTitle('Set to')).not.toBeInTheDocument()
  })

  it('qty input stays visible after clicking + button', async () => {
    setupStockMocks()
    renderPage()
    await selectWarehouse('Warehouse A')

    const qtyInput = screen.getAllByPlaceholderText('Qty')[0]
    await userEvent.type(qtyInput, '5')

    const addBtn = screen.getAllByTitle('Add')[0]
    await userEvent.click(addBtn)

    const { withinRow } = await getFirstRow()
    expect(withinRow.getByDisplayValue('5')).toBeInTheDocument()
  })

  it('preview updates when qty input changes after type is locked', async () => {
    setupStockMocks()
    renderPage()
    await selectWarehouse('Warehouse A')

    const qtyInput = screen.getAllByPlaceholderText('Qty')[0]
    await userEvent.type(qtyInput, '5')

    const addBtn = screen.getAllByTitle('Add')[0]
    await userEvent.click(addBtn)

    const { withinRow } = await getFirstRow()
    expect(withinRow.getByText('15')).toBeInTheDocument()

    const stillVisibleInput = withinRow.getByDisplayValue('5')
    await userEvent.clear(stillVisibleInput)
    await userEvent.type(stillVisibleInput, '3')

    expect(withinRow.getByText('13')).toBeInTheDocument()
  })

  it('clicking X (unstage) clears the locked type and restores all 3 buttons', async () => {
    setupStockMocks()
    renderPage()
    await selectWarehouse('Warehouse A')

    const qtyInput = screen.getAllByPlaceholderText('Qty')[0]
    await userEvent.type(qtyInput, '5')
    const addBtn = screen.getAllByTitle('Add')[0]
    await userEvent.click(addBtn)

    const { withinRow } = await getFirstRow()
    const saveBtn = withinRow.getByText('Save').closest('button')!
    const unstageBtn = saveBtn.parentElement!.querySelector('button:last-child')!
    await userEvent.click(unstageBtn)

    expect(withinRow.getByTitle('Add')).toBeInTheDocument()
    expect(withinRow.getByTitle('Subtract')).toBeInTheDocument()
    expect(withinRow.getByTitle('Set to')).toBeInTheDocument()
  })

  it('"−" button locks type as "min" — only − button remains', async () => {
    setupStockMocks()
    renderPage()
    await selectWarehouse('Warehouse A')

    const qtyInput = screen.getAllByPlaceholderText('Qty')[0]
    await userEvent.type(qtyInput, '3')

    const subBtn = screen.getAllByTitle('Subtract')[0]
    await userEvent.click(subBtn)

    const { withinRow } = await getFirstRow()
    expect(screen.getByText(/save all/i)).toBeInTheDocument()
    expect(withinRow.getByTitle('Subtract')).toBeInTheDocument()
    expect(withinRow.queryByTitle('Add')).not.toBeInTheDocument()
    expect(withinRow.queryByTitle('Set to')).not.toBeInTheDocument()
  })

  it('"=" button locks type as "set" — only = button remains', async () => {
    setupStockMocks()
    renderPage()
    await selectWarehouse('Warehouse A')

    const qtyInput = screen.getAllByPlaceholderText('Qty')[0]
    await userEvent.type(qtyInput, '10')

    const setBtn = screen.getAllByTitle('Set to')[0]
    await userEvent.click(setBtn)

    const { withinRow } = await getFirstRow()
    expect(screen.getByText(/save all/i)).toBeInTheDocument()
    expect(withinRow.getByTitle('Set to')).toBeInTheDocument()
    expect(withinRow.queryByTitle('Add')).not.toBeInTheDocument()
    expect(withinRow.queryByTitle('Subtract')).not.toBeInTheDocument()
  })

  it('pressing Enter in qty input locks type as "add"', async () => {
    setupStockMocks()
    renderPage()
    await selectWarehouse('Warehouse A')

    const qtyInput = screen.getAllByPlaceholderText('Qty')[0]
    await userEvent.type(qtyInput, '7')
    await userEvent.keyboard('{Enter}')

    const { withinRow } = await getFirstRow()
    expect(screen.getByText(/save all/i)).toBeInTheDocument()
    expect(withinRow.getByTitle('Add')).toBeInTheDocument()
    expect(withinRow.queryByTitle('Subtract')).not.toBeInTheDocument()
    expect(withinRow.queryByTitle('Set to')).not.toBeInTheDocument()
  })

  it('+/−/= buttons are disabled when qty input is empty', async () => {
    setupStockMocks()
    renderPage()
    await selectWarehouse('Warehouse A')

    const addBtns = screen.getAllByTitle('Add')
    const subBtns = screen.getAllByTitle('Subtract')
    const setBtns = screen.getAllByTitle('Set to')

    for (const btn of [...addBtns, ...subBtns, ...setBtns]) {
      expect(btn).toBeDisabled()
    }
  })

  it('no "Stage" button exists', () => {
    setupStockMocks()
    renderPage()
    expect(screen.queryByRole('button', { name: /stage/i })).not.toBeInTheDocument()
  })
})

it('shows error state with message and retry button when stock fetch fails', async () => {
  const refetchMock = vi.fn()
  vi.mocked(useAuth).mockReturnValue(mockAuth as never)
  vi.mocked(useProductVariantStocks).mockReturnValue(
    ({ data: undefined, isLoading: false, isError: true, error: { status: 500, message: 'Failed to load stock' }, refetch: refetchMock }) as never,
  )
  vi.mocked(useWarehouses).mockReturnValue(hookResult(mockWarehouses))
  vi.mocked(useAdjustStock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false } as never)
  vi.mocked(useProductVariants).mockReturnValue(hookResult(mockProductVariants))
  vi.mocked(useAllVariants).mockReturnValue(hookResult(mockProductVariants))
  renderPage()

  expect(screen.getByRole('alert')).toBeInTheDocument()
  expect(screen.getByText('Failed to load stock')).toBeInTheDocument()
  const retryBtn = screen.getByRole('button', { name: /retry/i })
  expect(retryBtn).toBeInTheDocument()
  await userEvent.click(retryBtn)
  expect(refetchMock).toHaveBeenCalled()
})

it('has "All Warehouses" as the first SelectItem in the warehouse dropdown', async () => {
  vi.mocked(useAuth).mockReturnValue(mockAuth as never)
  vi.mocked(useProductVariantStocks).mockReturnValue(hookResult(mockStockData))
  vi.mocked(useWarehouses).mockReturnValue(hookResult(mockWarehouses))
  vi.mocked(useAdjustStock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false } as never)
  vi.mocked(useProductVariants).mockReturnValue(hookResult(mockProductVariants))
  vi.mocked(useAllVariants).mockReturnValue(hookResult(mockProductVariants))
  renderPage()

  const warehouseTrigger = screen.getByRole('combobox')
  await userEvent.click(warehouseTrigger)

  expect(screen.getByRole('option', { name: /^all warehouses$/i })).toBeInTheDocument()
  expect(screen.getByRole('option', { name: /^warehouse a$/i })).toBeInTheDocument()
  expect(screen.getByRole('option', { name: /^warehouse b$/i })).toBeInTheDocument()
})

it('dates a row save from the field and shows a date error under it', async () => {
  vi.mocked(useAuth).mockReturnValue(mockAuth as never)
  vi.mocked(useProductVariantStocks).mockReturnValue(hookResult(mockStockWithVariants))
  vi.mocked(useWarehouses).mockReturnValue(hookResult(mockWarehouses))
  vi.mocked(useInventorySummary).mockReturnValue(hookResult({
    products: [{ variants: [{ variant_id: 'v1', latest_layer_unit_cost: '20.25' }] }],
  }))
  const save = vi.fn().mockRejectedValue({ status: 400, message: 'Validation failed.', fieldErrors: { error: 'Date cannot be in the future.' } })
  vi.mocked(useAdjustStock).mockReturnValue({ mutateAsync: save, isPending: false } as never)
  renderPage()
  await selectWarehouse('Warehouse A')
  expect(screen.queryByLabelText('Date and time (WIB)')).not.toBeInTheDocument()
  const row = within(screen.getByText('RS-001').closest('tr')!)
  await userEvent.type(row.getByPlaceholderText('Qty'), '2')
  await userEvent.click(row.getByTitle('Add'))
  const date = screen.getByLabelText('Date and time (WIB)')
  fireEvent.change(date, { target: { value: '2099-05-02T13:45' } })

  await userEvent.click(row.getByRole('button', { name: 'Save' }))

  expect(save).toHaveBeenCalledWith([expect.objectContaining({ occurred_at: '2099-05-02T06:45:00.000Z' })])
  expect(date).toHaveAccessibleDescription('Date cannot be in the future.')
  expect(date).toHaveFocus()
  expect(date).toHaveValue('2099-05-02T13:45')
})

const dateLabel = 'Date and time (WIB)'

async function stageTwoRows(save: ReturnType<typeof vi.fn>) {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-06-01T02:30:45.000Z'))
  vi.mocked(useAuth).mockReturnValue(mockAuth as never)
  vi.mocked(useProductVariantStocks).mockReturnValue(hookResult(mockStockWithVariants))
  vi.mocked(useWarehouses).mockReturnValue(hookResult(mockWarehouses))
  vi.mocked(useInventorySummary).mockReturnValue(hookResult({ products: [{ variants: [
    { variant_id: 'v1', latest_layer_unit_cost: '20.25' }, { variant_id: 'v2', latest_layer_unit_cost: '20.25' },
  ] }] }))
  vi.mocked(useAdjustStock).mockReturnValue({ mutateAsync: save, isPending: false } as never)
  renderPage()
  await selectWarehouse('Warehouse A')
  const rows = ['RS-001', 'BS-002'].map(sku => within(screen.getByText(sku).closest('tr')!))
  for (const row of rows) await stage(row)
  return rows
}

async function stage(row: ReturnType<typeof within>) {
  await userEvent.type(row.getByPlaceholderText('Qty'), '2')
  await userEvent.click(row.getByTitle('Add'))
}

it('keeps the chosen date for the rows still staged, then starts untouched for new work', async () => {
  const save = vi.fn().mockResolvedValue({ results: [], errors: [], summary: { successful: 1, failed: 0 } })
  const [first, second] = await stageTwoRows(save)
  fireEvent.change(screen.getByLabelText(dateLabel), { target: { value: '2026-05-02T13:45' } })

  await userEvent.click(first.getByRole('button', { name: 'Save' }))
  await userEvent.click(second.getByRole('button', { name: 'Save' }))

  expect(save.mock.calls.map(call => call[0][0].occurred_at))
    .toEqual(['2026-05-02T06:45:00.000Z', '2026-05-02T06:45:00.000Z'])
  expect(screen.queryByLabelText(dateLabel)).not.toBeInTheDocument()
  vi.setSystemTime(new Date('2026-06-01T03:00:00.000Z'))
  await stage(first)
  expect(screen.getByLabelText(dateLabel)).toHaveValue('2026-06-01T10:00')
  await userEvent.click(first.getByRole('button', { name: 'Save' }))
  expect(save.mock.calls[2][0][0]).not.toHaveProperty('occurred_at')
})

it('keeps the date in sight while anything is staged, even with nothing ready to save', async () => {
  const [first, second] = await stageTwoRows(vi.fn())
  fireEvent.change(screen.getByLabelText(dateLabel), { target: { value: '2026-05-02T13:45' } })

  for (const row of [first, second]) await userEvent.clear(row.getByPlaceholderText('Qty'))

  expect(screen.queryByRole('button', { name: /save all/i })).not.toBeInTheDocument()
  expect(screen.getByLabelText(dateLabel)).toHaveValue('2026-05-02T13:45')
})

it('drops a date error once another row is sent', async () => {
  const save = vi.fn()
    .mockRejectedValueOnce({ status: 409, message: 'An unexpected error occurred.', code: 'period_closed' })
    .mockResolvedValueOnce({ results: [], errors: [], summary: { successful: 1, failed: 0 } })
  const [first, second] = await stageTwoRows(save)
  await userEvent.click(first.getByRole('button', { name: 'Save' }))
  expect(screen.getByLabelText(dateLabel)).toHaveAccessibleDescription(/closed month/)

  await userEvent.click(second.getByRole('button', { name: 'Save' }))

  expect(screen.getByLabelText(dateLabel)).not.toHaveAccessibleDescription()
})
