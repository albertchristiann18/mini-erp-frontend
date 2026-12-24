import { render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { vi, it, expect } from 'vitest'
import { toast } from '../../../lib/toast'
import type { ReconcileResult } from '../../../hooks/api/useMarketplace'
import { idleMutation, queryError, queryPending, querySuccess } from '../../../test/queryHookFixtures'
import MarketplaceReconcilePage from '../MarketplaceReconcilePage'

vi.mock('../../../lib/toast', () => ({ toast: { error: vi.fn() } }))

vi.mock('../../../hooks/api/inventory', () => ({
  useWarehouses: vi.fn(),
}))

vi.mock('../../../hooks/api/usePnlReports', () => ({
  usePnlChannels: vi.fn(),
}))

vi.mock('../../../hooks/api/useMarketplace', () => ({
  useMarketplaceReconcileStock: vi.fn(),
}))

import { useWarehouses } from '../../../hooks/api/inventory'
import { usePnlChannels } from '../../../hooks/api/usePnlReports'
import { useMarketplaceReconcileStock } from '../../../hooks/api/useMarketplace'

const channelDefaults = { company: 'c1', is_active: true, shopee_seller_username: '', shopee_shop_id: null, tiktok_shop_id: null, cdate: '', udate: '' }
const mockChannels = [
  { ...channelDefaults, id: 'm1', platform: 'SHOPEE', display_name: 'North Shop' },
  { ...channelDefaults, id: 'm2', platform: 'TIKTOK', display_name: '' },
]

const mockWarehouses = {
  results: [
    { id: 'w1', name: 'Warehouse A', company: 'c1', address: '', is_active: true, cdate: '', udate: '' },
  ],
  count: 1, next: null, previous: null,
}

const mockPreviewResult: ReconcileResult = {
  reconciled: [
    { sku: 'SKU001', variant_id: 'v1', before: 10, after: 15, delta: 5 },
    { sku: 'SKU002', variant_id: 'v2', before: 20, after: 10, delta: -10 },
  ],
  skipped: [{ sku: 'SKU003', qty: 5 }],
  not_found: [
    { sku: 'SKU999', file_product_name: 'Shirt', file_variant_name: 'Blue' },
    { sku: 'SKU888', file_product_name: 'Socks', file_variant_name: '' },
  ],
  errors: [],
  summary: { total: 5, reconciled: 2, skipped: 1, not_found: 2 },
  dry_run: true,
}

const mockConfirmResult: ReconcileResult = {
  reconciled: [
    { sku: 'SKU001', variant_id: 'v1', before: 10, after: 15, delta: 5 },
  ],
  skipped: [{ sku: 'SKU003', qty: 5 }],
  not_found: [{ sku: 'SKU999', file_product_name: 'Shirt', file_variant_name: 'Blue' }],
  errors: [],
  summary: { total: 4, reconciled: 1, skipped: 1, not_found: 1 },
  dry_run: false,
}

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <MarketplaceReconcilePage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const hookResult = (data: unknown) => ({ data, isLoading: false }) as never

function selectWarehouse() {
  const comboboxes = screen.getAllByRole('combobox')
  const warehouseCombobox = comboboxes[1]
  fireEvent.click(warehouseCombobox)
  fireEvent.click(screen.getByRole('option', { name: /warehouse a/i }))
}

function attachFile() {
  const file = new File(['dummy'], 'test.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  const input = screen.getByLabelText(/export file/i) as HTMLInputElement
  fireEvent.change(input, { target: { files: [file] } })
}

function goToPreview() {
  selectWarehouse()
  attachFile()
}

it('renders step 1 with channel select, warehouse select, file input, preview button', () => {
  vi.mocked(useWarehouses).mockReturnValue(hookResult(mockWarehouses))
  vi.mocked(usePnlChannels).mockReturnValue(hookResult(mockChannels))
  vi.mocked(useMarketplaceReconcileStock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false } as never)
  renderPage()

  expect(screen.getByText('Sales channel (optional)')).toBeInTheDocument()
  expect(screen.getByText('Warehouse')).toBeInTheDocument()
  expect(screen.getByText('Export File (.xlsx)')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /preview changes/i })).toBeInTheDocument()
})

it('preview button disabled when no file or no warehouse selected', () => {
  vi.mocked(useWarehouses).mockReturnValue(hookResult(mockWarehouses))
  vi.mocked(usePnlChannels).mockReturnValue(hookResult(mockChannels))
  vi.mocked(useMarketplaceReconcileStock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false } as never)
  renderPage()

  const previewBtn = screen.getByRole('button', { name: /preview changes/i })
  expect(previewBtn).toBeDisabled()
})

it('after preview shows step 2 with reconciled count', async () => {
  vi.mocked(useWarehouses).mockReturnValue(hookResult(mockWarehouses))
  vi.mocked(usePnlChannels).mockReturnValue(hookResult(mockChannels))
  vi.mocked(useMarketplaceReconcileStock).mockReturnValue({ mutateAsync: vi.fn().mockResolvedValue(mockPreviewResult), isPending: false } as never)
  renderPage()

  goToPreview()

  await userEvent.click(screen.getByRole('button', { name: /preview changes/i }))

  expect(await screen.findByText('Will adjust')).toBeInTheDocument()
  expect(screen.getByText('Confirm & Apply')).toBeInTheDocument()
})

it('Back from preview returns to step 1', async () => {
  vi.mocked(useWarehouses).mockReturnValue(hookResult(mockWarehouses))
  vi.mocked(usePnlChannels).mockReturnValue(hookResult(mockChannels))
  vi.mocked(useMarketplaceReconcileStock).mockReturnValue({ mutateAsync: vi.fn().mockResolvedValue(mockPreviewResult), isPending: false } as never)
  renderPage()

  goToPreview()

  await userEvent.click(screen.getByRole('button', { name: /preview changes/i }))
  expect(await screen.findByText('Confirm & Apply')).toBeInTheDocument()

  const backButtons = screen.getAllByRole('button', { name: /^back$/i })
  await userEvent.click(backButtons[backButtons.length - 1])

  expect(screen.getByRole('button', { name: /preview changes/i })).toBeInTheDocument()
})

it('Confirm & Apply submits with dry_run=false and moves to step 3', async () => {
  const mutateAsync = vi.fn()
    .mockResolvedValueOnce(mockPreviewResult)
    .mockResolvedValueOnce(mockConfirmResult)
  vi.mocked(useWarehouses).mockReturnValue(hookResult(mockWarehouses))
  vi.mocked(usePnlChannels).mockReturnValue(hookResult(mockChannels))
  vi.mocked(useMarketplaceReconcileStock).mockReturnValue({ mutateAsync, isPending: false } as never)
  renderPage()

  goToPreview()

  await userEvent.click(screen.getByRole('button', { name: /preview changes/i }))
  expect(await screen.findByText('Confirm & Apply')).toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: /confirm & apply/i }))

  expect(await screen.findByText('Reconciliation complete')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /reconcile another file/i })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /back to stock/i })).toBeInTheDocument()
})

it('step 3 shows reconciliation complete message', async () => {
  const mutateAsync = vi.fn()
    .mockResolvedValueOnce(mockPreviewResult)
    .mockResolvedValueOnce(mockConfirmResult)
  vi.mocked(useWarehouses).mockReturnValue(hookResult(mockWarehouses))
  vi.mocked(usePnlChannels).mockReturnValue(hookResult(mockChannels))
  vi.mocked(useMarketplaceReconcileStock).mockReturnValue({ mutateAsync, isPending: false } as never)
  renderPage()

  goToPreview()

  await userEvent.click(screen.getByRole('button', { name: /preview changes/i }))
  expect(await screen.findByText('Confirm & Apply')).toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: /confirm & apply/i }))

  expect(await screen.findByText('Reconciliation complete')).toBeInTheDocument()
  expect(screen.getByText(/reconciled: 1 variants adjusted/i)).toBeInTheDocument()
  expect(screen.getByText(/skipped: 1 variants unchanged/i)).toBeInTheDocument()
  expect(screen.getByText(/not found: 1 skus unmatched/i)).toBeInTheDocument()
})

it('shows unmatched products and keeps the preview available after an apply failure', async () => {
  const user = userEvent.setup()
  const mutateAsync = vi.fn<(form: FormData) => Promise<ReconcileResult>>()
    .mockRejectedValueOnce({ status: 422, message: 'Spreadsheet could not be read' })
    .mockResolvedValueOnce(mockPreviewResult)
    .mockRejectedValueOnce({ status: 409, message: 'Reconciliation unavailable' })
    .mockResolvedValueOnce(mockConfirmResult)
  vi.mocked(useWarehouses).mockReturnValue(querySuccess(mockWarehouses))
  vi.mocked(usePnlChannels).mockReturnValue(querySuccess(mockChannels) as never)
  vi.mocked(useMarketplaceReconcileStock).mockReturnValue(idleMutation({ mutateAsync }))

  renderPage()
  await user.click(screen.getAllByRole('combobox')[0])
  await user.click(screen.getByRole('option', { name: 'TikTok' }))
  goToPreview()

  const preview = screen.getByRole('button', { name: 'Preview Changes' })
  await user.click(preview)
  expect(toast.error).toHaveBeenCalledWith('Spreadsheet could not be read')
  expect(preview).toBeEnabled()
  await user.click(preview)

  const unmatched = await screen.findByRole('button', { name: '2 SKUs not matched' })
  await user.click(unmatched)
  expect(screen.getByText('SKU999')).toBeInTheDocument()
  expect(screen.getByText('Shirt.Blue')).toBeInTheDocument()
  await user.click(unmatched)
  expect(screen.queryByText('SKU999')).not.toBeInTheDocument()

  const confirm = screen.getByRole('button', { name: 'Confirm & Apply' })
  await user.click(confirm)
  expect(toast.error).toHaveBeenCalledWith('Failed to apply reconciliation')
  expect(confirm).toBeEnabled()
  await user.click(confirm)
  expect(await screen.findByRole('heading', { name: 'Reconciliation complete' })).toBeInTheDocument()
  expect(mutateAsync.mock.calls.map(([form]) => ({
    channel: form.get('channel'),
    legacy: form.has('marketplace_id'),
    warehouse: form.get('warehouse_id'),
    dryRun: form.get('dry_run'),
  }))).toEqual([
    { channel: 'm2', legacy: false, warehouse: 'w1', dryRun: 'true' },
    { channel: 'm2', legacy: false, warehouse: 'w1', dryRun: 'true' },
    { channel: 'm2', legacy: false, warehouse: 'w1', dryRun: 'false' },
    { channel: 'm2', legacy: false, warehouse: 'w1', dryRun: 'false' },
  ])

  await user.click(screen.getByRole('button', { name: 'Reconcile Another File' }))
  expect(screen.getByRole('button', { name: 'Preview Changes' })).toBeDisabled()
})

const unavailable = { status: 503, message: 'Channels unavailable' }

it.each([
  ['loading', () => queryPending<typeof mockChannels>(), 'Loading sales channels...'],
  ['empty', () => querySuccess([]), 'No sales channels.'],
  ['failed', () => queryError<typeof mockChannels, typeof unavailable>(unavailable, vi.fn()), 'Could not load sales channels'],
])('says when the channel list is %s and still reconciles without a channel', async (_state, result, text) => {
  const mutateAsync = vi.fn().mockResolvedValue(mockPreviewResult)
  vi.mocked(useWarehouses).mockReturnValue(hookResult(mockWarehouses))
  vi.mocked(usePnlChannels).mockReturnValue(result() as never)
  vi.mocked(useMarketplaceReconcileStock).mockReturnValue(idleMutation({ mutateAsync }))
  renderPage()

  expect(screen.getByText(text)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('combobox'))
  fireEvent.click(screen.getByRole('option', { name: 'Warehouse A' }))
  attachFile()
  await userEvent.click(screen.getByRole('button', { name: 'Preview Changes' }))

  expect(await screen.findByText('Will adjust')).toBeInTheDocument()
  expect(mutateAsync.mock.calls[0][0].has('channel')).toBe(false)
})
