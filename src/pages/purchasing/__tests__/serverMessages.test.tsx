/**
 * The server's own words must reach the user. Every case replies through MSW, so the real
 * axios interceptor shapes the error; a hand-made rejected value would hide the bug.
 */
import { act, render, renderHook, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { MemoryRouter } from 'react-router-dom'
import type { PropsWithChildren } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import client from '../../../api/client'
import { createPurchaseOrder, updatePurchaseOrder } from '../../../api/purchasing'
import { apiErrorLines } from '../../../hooks/purchasing/purchaseOrderDetailHelpers'
import { usePurchaseOrderDetail } from '../../../hooks/purchasing/usePurchaseOrderDetail'
import { usePreviewSourcingPool } from '../../../hooks/purchasing/useSourcingPool'
import { toast } from '../../../lib/toast'
import { apiBaseUrl, createAuthQueryWrapper, registerApiServer } from '../../../test/apiHookTestUtils'
import { server } from '../../../test/mswServer'
import type { PurchaseOrder } from '../../../types/purchasing'
import { UploadStep } from '../SourcingImportWizard/UploadStep'
import { SupplierFormModal } from '../SupplierFormModal'
import SuppliersPage from '../SuppliersPage'

vi.mock('../../../lib/toast', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() } }))

registerApiServer()
beforeEach(() => vi.clearAllMocks())

const url = (path: string) => `${apiBaseUrl}${path}`

// Built per call: a wrapper that made its own client would drop the cache on every re-render.
function createWrapper() {
  const AuthWrapper = createAuthQueryWrapper()
  return function Wrapper({ children }: PropsWithChildren) {
    return <AuthWrapper><MemoryRouter>{children}</MemoryRouter></AuthWrapper>
  }
}

it('says why a supplier was not saved', async () => {
  server.use(http.post(url('/suppliers/'), () => HttpResponse.json({ error: 'Supplier already exists.' }, { status: 400 })))
  const user = userEvent.setup()
  render(<SupplierFormModal open onClose={vi.fn()} />, { wrapper: createWrapper() })
  await user.type(screen.getByPlaceholderText('Supplier name'), 'Acme')
  await user.click(screen.getByRole('button', { name: 'Create' }))

  await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Supplier already exists.'))
})

it('says why a supplier was not deleted', async () => {
  server.use(
    http.get(url('/suppliers/'), () => HttpResponse.json({
      count: 1, next: null, previous: null, results: [{ id: 's1', name: 'Acme', is_active: true }],
    })),
    http.delete(url('/suppliers/s1/'), () => HttpResponse.json({ detail: 'Supplier has orders.' }, { status: 409 })),
  )
  const user = userEvent.setup()
  const { baseElement } = render(<SuppliersPage />, { wrapper: createWrapper() })
  await screen.findByRole('cell', { name: 'Acme' })
  await user.click(baseElement.querySelector<HTMLElement>('.lucide-trash-2')!.closest('button')!)
  await user.click(screen.getByRole('button', { name: 'Delete' }))

  await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Supplier has orders.'))
})

const order = {
  id: 'po-1', status: 'ORDERED', order_details: [], editable_fields: { header: ['note'], order_detail: [] },
} as Partial<PurchaseOrder> as PurchaseOrder

function renderDetail(po: PurchaseOrder | undefined) {
  return renderHook(() => usePurchaseOrderDetail({
    po, isCreating: !po, stockMap: new Map(),
    createMutateAsync: createPurchaseOrder,
    updateMutateAsync: ({ id, data }) => updatePurchaseOrder(id, data),
  }), { wrapper: createWrapper() })
}

it.each([
  [{ supplier_id: ['Supplier is locked after a payment.'] }, /^Supplier: Supplier is locked after a payment\.$/],
  [{ error: 'Order is closed.' }, /^Order is closed\.$/],
  [{ order_details: [{}, { ordered_qty: ['Must be positive.'] }] }, /: Must be positive\.$/],
])('says why an order was not saved: %j', async (body, message) => {
  server.use(http.patch(url('/purchase-order/po-1/'), () => HttpResponse.json(body, { status: 400 })))
  const { result } = renderDetail(order)
  act(() => result.current.enterEditMode())
  act(() => result.current.setHeaderField('note', 'Changed'))
  await act(async () => result.current.handleSave())

  expect(result.current.validationErrors).toEqual([expect.stringMatching(message)])
})

it.each([
  ['status', 'Status'],
  ['order_details', 'Order Items'],
  ['warehouse_id', 'Warehouse'],
  ['product_variant_id', 'Variant'],
  ['actual_shipping_fee', 'Actual Freight'],
  ['occurred_at', 'Date and time (WIB)'],
  ['short_receipts', 'Short Receipts'],
])('names the %s field in words', (field, label) => {
  expect(apiErrorLines({ status: 400, message: '', fieldErrors: { [field]: 'Refused.' } })).toEqual([`${label}: Refused.`])
})

function createOrder() {
  const { result } = renderDetail(undefined)
  act(() => {
    result.current.setHeaderField('warehouse_id', 'w1')
    result.current.handleAddItemFromModal([{
      product_variant_id: 'v1', product_variant_label: 'Blue', product_id: 'p1', product_name: 'Shirt',
      product_supplier_link: null, product_photo_url: null, ordered_qty: '3', unit_price_foreign: '2',
      discounted_unit_price_foreign: '',
    }])
  })
  return result
}

it('says why an order was not created', async () => {
  server.use(http.post(url('/purchase-order/'), () => HttpResponse.json(
    { order_details: [{ ordered_qty: ['Must be positive.'] }] }, { status: 400 },
  )))
  const result = createOrder()
  await act(async () => result.current.handleCreate())

  expect(result.current.validationErrors).toEqual([expect.stringMatching(/: Must be positive\.$/)])
})

it('toasts the general reason an order was not created', async () => {
  server.use(http.post(url('/purchase-order/'), () => HttpResponse.json({ detail: 'Period is closed.' }, { status: 409 })))
  const result = createOrder()
  await act(async () => result.current.handleCreate())

  expect(toast.error).toHaveBeenCalledWith('Period is closed.')
})

it('toasts the general reason an order was not saved', async () => {
  server.use(http.patch(url('/purchase-order/po-1/'), () => HttpResponse.json(
    { non_field_errors: ['Order was changed by someone else.'] }, { status: 400 },
  )))
  const { result } = renderDetail(order)
  act(() => result.current.enterEditMode())
  act(() => result.current.setHeaderField('note', 'Changed'))
  await act(async () => result.current.handleSave())

  expect(toast.error).toHaveBeenCalledWith('Order was changed by someone else.')
})

it('does not count a refused header row as a skipped row', async () => {
  const message = 'Missing required columns: unit_price'
  server.use(http.post(url('/sourcing-pool/preview/'), () => HttpResponse.json({
    valid: [], errors: [{ row: 1, message }], missing_colors: [], missing_product_names: [], dim_mismatches: [],
  })))
  const { result } = renderHook(usePreviewSourcingPool, { wrapper: createWrapper() })
  // The Node adapter cannot send a jsdom File; the browser one can.
  const nodeAdapter = client.defaults.adapter
  client.defaults.adapter = 'xhr'
  const preview = await act(() => result.current.mutateAsync(new File(['x'], 'sheet.xlsx')))
  client.defaults.adapter = nodeAdapter
  render(
    <UploadStep selectedFile={null} onFileChange={vi.fn()} previewResult={preview} isPreviewPending={false}
      isImportPending={false} dimMismatchResolutions={{}} onDimMismatchChange={vi.fn()} missingColorForms={{}}
      onMissingColorChange={vi.fn()} isSaveColorsPending={false} onSaveAllColors={vi.fn()} onPreview={vi.fn()}
      onBack={vi.fn()} onContinue={vi.fn()} />,
  )

  expect(screen.getByText(`Row 1: ${message}`)).toBeInTheDocument()
  expect(screen.queryByText(/rows skipped/)).not.toBeInTheDocument()
})

