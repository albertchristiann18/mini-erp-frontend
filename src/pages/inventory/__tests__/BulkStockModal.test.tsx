import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { vi, it, expect, beforeAll } from 'vitest'
import { BulkStockModal } from '../BulkStockModal'
import { toast } from '../../../lib/toast'
import { idleMutation, querySuccess } from '../../../test/queryHookFixtures'

vi.mock('../../../lib/toast', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

vi.mock('../../../hooks/api/inventory', () => ({
  useAllVariants: vi.fn(),
  useWarehouses: vi.fn(),
  useInventorySummary: () => ({ data: undefined }),
  useAdjustStock: vi.fn(),
}))

import { useAllVariants, useWarehouses, useAdjustStock } from '../../../hooks/api/inventory'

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

const mockVariants = {
  results: [
    { id: 'v1', name: 'Red Shirt', sku_variant_code: 'RS-001', product: 'p1', product_name: 'Shirt', company: 'c1', sku: 'SHT', base_price: 100, total_available_qty: 10, total_incoming_qty: 0, is_active: true, cdate: '', udate: '' },
    { id: 'v2', name: 'Blue Shirt', sku_variant_code: 'BS-002', product: 'p1', product_name: 'Shirt', company: 'c1', sku: 'SHT', base_price: 100, total_available_qty: 5, total_incoming_qty: 0, is_active: true, cdate: '', udate: '' },
    { id: 'v3', name: 'Green Pants', sku_variant_code: 'GP-003', product: 'p2', product_name: 'Pants', company: 'c1', sku: 'PNT', base_price: 200, total_available_qty: 3, total_incoming_qty: 0, is_active: true, cdate: '', udate: '' },
  ],
  count: 3, next: null, previous: null,
}

const mockWarehouses = {
  results: [
    { id: 'w1', name: 'Warehouse A', company: 'c1', address: '', is_active: true, cdate: '', udate: '' },
  ],
  count: 1, next: null, previous: null,
}

function renderModal() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <BulkStockModal open={true} onClose={vi.fn()} />
    </QueryClientProvider>,
  )
}

const hookResult = (data: unknown) => ({ data, isLoading: false }) as never

it('renders search input and shows dropdown on focus', async () => {
  vi.mocked(useAllVariants).mockReturnValue(hookResult(mockVariants))
  vi.mocked(useWarehouses).mockReturnValue(hookResult(mockWarehouses))
  vi.mocked(useAdjustStock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false } as never)
  renderModal()

  const input = screen.getByPlaceholderText('Search variant...')
  expect(input).toBeInTheDocument()

  await userEvent.click(input)

  expect(screen.getByText('Shirt · Red Shirt')).toBeInTheDocument()
})

it('filters variants by SKU', async () => {
  vi.mocked(useAllVariants).mockReturnValue(hookResult(mockVariants))
  vi.mocked(useWarehouses).mockReturnValue(hookResult(mockWarehouses))
  vi.mocked(useAdjustStock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false } as never)
  renderModal()

  const input = screen.getByPlaceholderText('Search variant...')
  await userEvent.click(input)
  await userEvent.type(input, 'RS-001')

  expect(screen.getByText('Shirt · Red Shirt')).toBeInTheDocument()
  expect(screen.queryByText('Blue Shirt')).not.toBeInTheDocument()
  expect(screen.queryByText('Green Pants')).not.toBeInTheDocument()
})

it('filters variants by name', async () => {
  vi.mocked(useAllVariants).mockReturnValue(hookResult(mockVariants))
  vi.mocked(useWarehouses).mockReturnValue(hookResult(mockWarehouses))
  vi.mocked(useAdjustStock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false } as never)
  renderModal()

  const input = screen.getByPlaceholderText('Search variant...')
  await userEvent.click(input)
  await userEvent.type(input, 'Green')

  expect(screen.getByText('Pants · Green Pants')).toBeInTheDocument()
  expect(screen.queryByText('Red Shirt')).not.toBeInTheDocument()
  expect(screen.queryByText('Blue Shirt')).not.toBeInTheDocument()
})

it('selects variant on click and shows selected value in input', async () => {
  vi.mocked(useAllVariants).mockReturnValue(hookResult(mockVariants))
  vi.mocked(useWarehouses).mockReturnValue(hookResult(mockWarehouses))
  vi.mocked(useAdjustStock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false } as never)
  renderModal()

  const input = screen.getByPlaceholderText('Search variant...')
  await userEvent.click(input)
  await userEvent.click(screen.getByText('Shirt · Red Shirt'))

  expect(input).toHaveValue('Shirt · Red Shirt')
})

it('pressing Enter selects the first matching variant', async () => {
  vi.mocked(useAllVariants).mockReturnValue(hookResult(mockVariants))
  vi.mocked(useWarehouses).mockReturnValue(hookResult(mockWarehouses))
  vi.mocked(useAdjustStock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false } as never)
  renderModal()

  const input = screen.getByPlaceholderText('Search variant...')
  await userEvent.click(input)
  await userEvent.type(input, 'Blue')

  await userEvent.keyboard('{Enter}')

  expect(input).toHaveValue('Shirt · Blue Shirt')
})

it('shows SKU code below the name in the dropdown', async () => {
  vi.mocked(useAllVariants).mockReturnValue(hookResult(mockVariants))
  vi.mocked(useWarehouses).mockReturnValue(hookResult(mockWarehouses))
  vi.mocked(useAdjustStock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false } as never)
  renderModal()

  const input = screen.getByPlaceholderText('Search variant...')
  await userEvent.click(input)

  const skuRS = screen.getByText('RS-001')
  expect(skuRS).toBeInTheDocument()
  expect(skuRS.className).toContain('font-mono')

  expect(screen.getByText('BS-002')).toBeInTheDocument()
  expect(screen.getByText('GP-003')).toBeInTheDocument()
})

it('Escape closes the dropdown without selecting', async () => {
  vi.mocked(useAllVariants).mockReturnValue(hookResult(mockVariants))
  vi.mocked(useWarehouses).mockReturnValue(hookResult(mockWarehouses))
  vi.mocked(useAdjustStock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false } as never)
  renderModal()

  const input = screen.getByPlaceholderText('Search variant...')
  await userEvent.click(input)

  expect(screen.getByText('Shirt · Red Shirt')).toBeInTheDocument()

  await userEvent.keyboard('{Escape}')

  expect(screen.queryByText('Shirt · Red Shirt')).not.toBeInTheDocument()
  expect(input).toHaveValue('')
})

it('shows "No variants found" when filter matches nothing', async () => {
  vi.mocked(useAllVariants).mockReturnValue(hookResult(mockVariants))
  vi.mocked(useWarehouses).mockReturnValue(hookResult(mockWarehouses))
  vi.mocked(useAdjustStock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false } as never)
  renderModal()

  const input = screen.getByPlaceholderText('Search variant...')
  await userEvent.click(input)
  await userEvent.type(input, 'ZZZZ')

  expect(screen.getByText('No variants found')).toBeInTheDocument()
})

it('preview section is hidden when no valid rows exist', async () => {
  vi.mocked(useAllVariants).mockReturnValue(hookResult(mockVariants))
  vi.mocked(useWarehouses).mockReturnValue(hookResult(mockWarehouses))
  vi.mocked(useAdjustStock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false } as never)
  renderModal()

  expect(screen.queryByText(/changes? ready/i)).not.toBeInTheDocument()
})

it('preview appears (collapsed header) when valid rows exist', async () => {
  vi.mocked(useAllVariants).mockReturnValue(hookResult(mockVariants))
  vi.mocked(useWarehouses).mockReturnValue(hookResult(mockWarehouses))
  vi.mocked(useAdjustStock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false } as never)
  renderModal()

  const input = screen.getByPlaceholderText('Search variant...')
  await userEvent.click(input)
  await userEvent.click(screen.getByText('Shirt · Red Shirt'))

  const warehouseTrigger = screen.getAllByRole('combobox')[0]
  await userEvent.click(warehouseTrigger)
  await userEvent.click(screen.getByRole('option', { name: /Warehouse A/ }))

  const qtyInput = screen.getAllByRole('spinbutton')[0]
  await userEvent.clear(qtyInput)
  await userEvent.type(qtyInput, '10')

  expect(screen.getByText(/1 change ready/i)).toBeInTheDocument()
})

it('clicking the toggle expands the preview showing variant name and warehouse', async () => {
  vi.mocked(useAllVariants).mockReturnValue(hookResult(mockVariants))
  vi.mocked(useWarehouses).mockReturnValue(hookResult(mockWarehouses))
  vi.mocked(useAdjustStock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false } as never)
  renderModal()

  const input = screen.getByPlaceholderText('Search variant...')
  await userEvent.click(input)
  await userEvent.click(screen.getByText('Shirt · Red Shirt'))

  const warehouseTrigger = screen.getAllByRole('combobox')[0]
  await userEvent.click(warehouseTrigger)
  await userEvent.click(screen.getByRole('option', { name: /Warehouse A/ }))

  const qtyInput = screen.getAllByRole('spinbutton')[0]
  await userEvent.clear(qtyInput)
  await userEvent.type(qtyInput, '10')

  const header = screen.getByText('1 change ready')
  await userEvent.click(header)
  await userEvent.click(header)

  expect(screen.getAllByText(/Shirt · Red Shirt/).length).toBeGreaterThan(0)
  expect(screen.getAllByText(/Warehouse A/).length).toBeGreaterThan(0)
})

it('"Update Stock" button is disabled when no valid rows', async () => {
  vi.mocked(useAllVariants).mockReturnValue(hookResult(mockVariants))
  vi.mocked(useWarehouses).mockReturnValue(hookResult(mockWarehouses))
  vi.mocked(useAdjustStock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false } as never)
  renderModal()

  const updateButton = screen.getByRole('button', { name: /update stock/i })
  expect(updateButton).toBeDisabled()
})

it('keeps prepared adjustments after rejection and saves the entire batch on retry', async () => {
  const user = userEvent.setup()
  const save = vi.fn<ReturnType<typeof useAdjustStock>['mutateAsync']>()
    .mockRejectedValueOnce({ status: 400, message: 'Insufficient costed stock.' })
    .mockResolvedValueOnce({ summary: { successful: 2, failed: 0 } })
  vi.mocked(useAllVariants).mockReturnValue(querySuccess({
    ...mockVariants,
    results: mockVariants.results.map(variant => ({
      ...variant, product_supplier_link: null, product_photo_url: null, photo_url: null,
    })),
  }))
  vi.mocked(useWarehouses).mockReturnValue(querySuccess(mockWarehouses))
  vi.mocked(useAdjustStock).mockReturnValue(idleMutation({ mutateAsync: save }))
  renderModal()

  await user.click(screen.getByRole('button', { name: '+ Add Row' }))
  const rows = screen.getAllByRole('row').slice(1)
  for (const [rowIndex, variant] of ['Shirt · Red Shirt', 'Shirt · Blue Shirt'].entries()) {
    const row = within(rows[rowIndex])
    await user.click(row.getByPlaceholderText('Search variant...'))
    await user.click(row.getByRole('button', { name: new RegExp(variant) }))
    const [warehouse, operation] = row.getAllByRole('combobox')
    await user.click(warehouse)
    await user.click(await screen.findByRole('option', { name: 'Warehouse A' }))
    await user.click(operation)
    await user.click(await screen.findByRole('option', { name: rowIndex === 0 ? 'Add' : 'Remove' }))
    const qty = row.getByRole('spinbutton')
    await user.clear(qty)
    await user.type(qty, rowIndex === 0 ? '4' : '2')
    if (rowIndex === 0) {
      await user.type(row.getByLabelText('Unit Cost (IDR)'), '12.34')
    } else {
      await user.click(row.getByRole('combobox', { name: 'Reason' }))
      await user.click(await screen.findByRole('option', { name: 'Endorse' }))
    }
  }
  expect(screen.getByText('2 changes ready')).toBeInTheDocument()
  expect(screen.getByText('Add 4')).toBeInTheDocument()
  expect(screen.getByText('Remove 2')).toBeInTheDocument()

  const submit = screen.getByRole('button', { name: 'Update Stock' })
  await user.click(submit)
  expect(toast.error).toHaveBeenCalledWith('Insufficient costed stock.')
  expect(screen.getByText('2 changes ready')).toBeInTheDocument()
  await user.click(submit)

  expect(toast.success).toHaveBeenCalledWith('Updated 2 stocks')
  expect(save).toHaveBeenLastCalledWith([
    { variant_id: 'v1', warehouse_id: 'w1', qty: 4, type: 'add', unit_cost: '12.34' },
    { variant_id: 'v2', warehouse_id: 'w1', qty: 2, type: 'min', reason: 'endorse' },
  ])
})

it('keeps an edited date for the retry, sends it on the item and resets it after success', async () => {
  const user = userEvent.setup()
  const save = vi.fn()
    .mockRejectedValueOnce({ status: 409, message: 'An unexpected error occurred.', code: 'period_closed' })
    .mockResolvedValueOnce({ summary: { successful: 1, failed: 0 } })
  vi.mocked(useAllVariants).mockReturnValue(hookResult(mockVariants))
  vi.mocked(useWarehouses).mockReturnValue(hookResult(mockWarehouses))
  vi.mocked(useAdjustStock).mockReturnValue(idleMutation({ mutateAsync: save }))
  renderModal()
  await user.click(screen.getByPlaceholderText('Search variant...'))
  await user.click(screen.getByRole('button', { name: /Shirt · Red Shirt/ }))
  const [warehouse, operation] = screen.getAllByRole('combobox')
  await user.click(warehouse)
  await user.click(await screen.findByRole('option', { name: 'Warehouse A' }))
  await user.click(operation)
  await user.click(await screen.findByRole('option', { name: 'Add' }))
  await user.type(screen.getByRole('spinbutton', { name: 'Qty' }), '4')
  await user.type(screen.getByLabelText('Unit Cost (IDR)'), '12')
  const date = screen.getByLabelText('Date and time (WIB)')
  fireEvent.change(date, { target: { value: '2026-05-02T13:45' } })

  await user.click(screen.getByRole('button', { name: 'Update Stock' }))
  expect(date).toHaveAccessibleDescription(/closed month/)
  expect(date).toHaveFocus()
  expect(date).toHaveValue('2026-05-02T13:45')
  await user.click(screen.getByRole('button', { name: 'Update Stock' }))

  expect(save).toHaveBeenLastCalledWith([expect.objectContaining({ occurred_at: '2026-05-02T06:45:00.000Z' })])
  expect(date).not.toHaveValue('2026-05-02T13:45')
})
