import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, vi, it, expect } from 'vitest'
import { toast } from '../../../lib/toast'
import { useAuth } from '../../../contexts/AuthContext'
import { useVariantSearch, useWarehouses } from '../../../hooks/api/inventory'
import { authSession, idleMutation, querySuccess } from '../../../test/queryHookFixtures'
import { salesOrderFixture } from '../../../test/salesOrderFixture'
import SalesOrdersPage from '../SalesOrdersPage'

vi.mock('../../../lib/toast', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

vi.mock('../../../hooks/api/useSales', () => ({
  useSalesOrders: vi.fn(),
  useConfirmSalesOrder: vi.fn(),
  useCancelSalesOrder: vi.fn(),
  useCreateSalesOrder: vi.fn(),
}))

vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: vi.fn(() => ({ user: null })),
}))

vi.mock('../../../hooks/api/inventory', () => ({
  useWarehouses: vi.fn(() => ({ data: { results: [] } })),
  useVariantSearch: vi.fn(),
}))

import { useSalesOrders, useConfirmSalesOrder, useCancelSalesOrder, useCreateSalesOrder } from '../../../hooks/api/useSales'

const mockOrders = [salesOrderFixture]

beforeEach(() => {
  vi.useRealTimers()
  vi.mocked(useAuth).mockReset()
  vi.mocked(useWarehouses).mockReset()
  vi.mocked(useVariantSearch).mockReset()
  vi.mocked(toast.error).mockClear()
  vi.mocked(useCreateSalesOrder).mockReset()
  vi.mocked(useConfirmSalesOrder).mockReturnValue(idleMutation())
  vi.mocked(useCancelSalesOrder).mockReturnValue(idleMutation())
})

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={qc}>
      <SalesOrdersPage />
    </QueryClientProvider>,
  )
}

it('shows loading spinner while fetching sales orders', () => {
  vi.mocked(useSalesOrders).mockReturnValue({
    data: undefined, isLoading: true, isError: false, error: null, refetch: vi.fn(),
  } as never)
  renderPage()
  expect(screen.getByRole('status', { name: /loading/i })).toBeInTheDocument()
})

it('shows error message when sales orders fetch fails', () => {
  const refetch = vi.fn()
  vi.mocked(useSalesOrders).mockReturnValue({
    data: undefined, isLoading: false, isError: true,
    error: { status: 500, message: 'Failed to load orders' }, refetch,
  } as never)
  renderPage()
  expect(screen.getByRole('alert')).toBeInTheDocument()
  expect(screen.getByText('Failed to load orders')).toBeInTheDocument()
})

it('shows empty state when there are no orders', () => {
  vi.mocked(useSalesOrders).mockReturnValue({
    data: { results: [], count: 0, next: null, previous: null },
    isLoading: false, isError: false, error: null, refetch: vi.fn(),
  } as never)
  renderPage()
  expect(screen.getByText('No sales orders found.')).toBeInTheDocument()
})

it('renders order row when data is available', () => {
  vi.mocked(useSalesOrders).mockReturnValue({
    data: { results: mockOrders, count: 1, next: null, previous: null },
    isLoading: false, isError: false, error: null, refetch: vi.fn(),
  } as never)
  renderPage()
  expect(screen.getByText('ORD-001')).toBeInTheDocument()
})

it('shows confirm and cancellation outcomes for the selected open order', async () => {
  const user = userEvent.setup()
  const reason = 'Insufficient stock for variant Default. Available: 3, Required: 4.'
  const refused = { status: 400, message: 'Validation failed.', fieldErrors: { error: reason } }
  const noReason = { status: 500, message: 'An unexpected error occurred.' }
  const confirm = vi.fn<ReturnType<typeof useConfirmSalesOrder>['mutateAsync']>()
    .mockRejectedValueOnce(noReason)
    .mockRejectedValueOnce(refused)
    .mockResolvedValueOnce(undefined)
  const cancel = vi.fn<ReturnType<typeof useCancelSalesOrder>['mutateAsync']>()
    .mockRejectedValueOnce(noReason)
    .mockRejectedValueOnce(refused)
    .mockResolvedValueOnce(undefined)
  vi.mocked(useAuth).mockReturnValue(authSession(true))
  vi.mocked(useConfirmSalesOrder).mockReturnValue(idleMutation({ mutateAsync: confirm }))
  vi.mocked(useCancelSalesOrder).mockReturnValue(idleMutation({ mutateAsync: cancel }))
  vi.mocked(useSalesOrders).mockReturnValue(querySuccess({
    results: [...mockOrders, { ...salesOrderFixture, id: 'o2', order_number: 'ORD-002', status: 'PENDING' }],
    count: 2, next: null, previous: null,
  }))
  renderPage()

  const completed = within(screen.getByRole('row', { name: /ord-001/i }))
  expect(completed.queryByRole('button', { name: 'Confirm' })).not.toBeInTheDocument()
  expect(completed.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument()
  const pending = within(screen.getByRole('row', { name: /ord-002/i }))

  await user.click(pending.getByRole('button', { name: 'Confirm' }))
  expect(toast.error).toHaveBeenLastCalledWith('Failed to confirm order')
  await user.click(pending.getByRole('button', { name: 'Confirm' }))
  expect(toast.error).toHaveBeenLastCalledWith(reason)
  await user.click(pending.getByRole('button', { name: 'Confirm' }))
  expect(toast.success).toHaveBeenCalledWith('Order confirmed')
  expect(confirm.mock.calls).toEqual([['o2'], ['o2'], ['o2']])

  await user.click(pending.getByRole('button', { name: 'Cancel' }))
  expect(toast.error).toHaveBeenLastCalledWith('Failed to cancel order')
  await user.click(pending.getByRole('button', { name: 'Cancel' }))
  expect(toast.error).toHaveBeenLastCalledWith(reason)
  await user.click(pending.getByRole('button', { name: 'Cancel' }))
  expect(toast.success).toHaveBeenCalledWith('Order cancelled')
  expect(cancel.mock.calls).toEqual([['o2'], ['o2'], ['o2']])
})

it('returns to the first page when filtering orders by status', async () => {
  const user = userEvent.setup()
  vi.mocked(useSalesOrders).mockImplementation((status, page) => querySuccess({
    results: status === 'PENDING'
      ? [{ ...salesOrderFixture, id: 'pending-1', order_number: 'PENDING-01', status: 'PENDING' }]
      : [{ ...salesOrderFixture, order_number: page === 2 ? 'ORD-021' : 'ORD-001' }],
    count: status === 'PENDING' ? 1 : 21, next: null, previous: null,
  }))
  renderPage()

  await user.click(screen.getByRole('button', { name: 'Next' }))
  expect(screen.getByText('ORD-021')).toBeInTheDocument()
  expect(screen.getByText('Page 2 of 2')).toBeInTheDocument()
  await user.click(screen.getByRole('combobox'))
  await user.click(screen.getByRole('option', { name: 'PENDING' }))
  expect(screen.getByText('PENDING-01')).toBeInTheDocument()
  expect(screen.queryByText('ORD-021')).not.toBeInTheDocument()
  expect(vi.mocked(useSalesOrders)).toHaveBeenLastCalledWith('PENDING', 1)
})

function setupOrderForm(create: ReturnType<typeof useCreateSalesOrder>['mutateAsync']) {
  vi.mocked(useAuth).mockReturnValue(authSession(true))
  vi.mocked(useWarehouses).mockReturnValue(querySuccess({
    results: [{ id: 'w1', name: 'Main Warehouse', company: 'co1', address: '', is_active: true, cdate: '', udate: '' }],
    count: 1, next: null, previous: null,
  }))
  const shirt = {
    id: 'v1', name: 'Blue Shirt', sku_variant_code: 'SHIRT-B', product: 'p1', product_name: 'Shirt', product_sku: 'SHIRT',
    category_name: 'Clothing', product_supplier_link: null, product_photo_url: null, base_price: 75000,
    total_available_qty: 2, physical_qty: 2, is_active: true, last_unit_price_foreign: null, last_currency: null,
    last_discounted_unit_price_foreign: null,
  }
  vi.mocked(useVariantSearch).mockImplementation(({ search }) => {
    const results = search === 'SHIRT-B' ? [shirt] : []
    return querySuccess({ results, count: results.length, next: null, previous: null })
  })
  vi.mocked(useCreateSalesOrder).mockReturnValue(idleMutation({ mutateAsync: create }))
  vi.mocked(useSalesOrders).mockReturnValue(querySuccess({ results: [], count: 0, next: null, previous: null }))
  renderPage()
}

async function fillOrderVariant(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'New Order' }))
  const dialog = screen.getByRole('dialog', { name: 'New Sales Order' })
  const order = within(dialog)
  await user.click(order.getByRole('button', { name: 'Select variant' }))
  await user.type(order.getByPlaceholderText('Search name or SKU...'), 'SHIRT-B{Enter}')
  await user.click(order.getByRole('button', { name: /^Shirt/ }))
  return { dialog, order }
}

async function fillOrder(user: ReturnType<typeof userEvent.setup>) {
  const { dialog, order } = await fillOrderVariant(user)
  await user.click(order.getAllByRole('combobox')[0])
  await user.click(screen.getByRole('option', { name: 'Main Warehouse' }))
  expect(order.getByRole('button', { name: 'Shirt · Blue Shirt (SHIRT-B)' })).toBeInTheDocument()
  const [quantity, price, fee] = order.getAllByRole('spinbutton')
  await user.clear(quantity)
  await user.type(quantity, '2')
  await user.clear(price)
  await user.type(price, '75000')
  await user.clear(fee)
  await user.type(fee, '2500')
  return { dialog, order, quantity, submit: order.getByRole('button', { name: 'Create Order' }) }
}

it('keeps order details after a rejected submission and creates the order on retry', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-03-01T02:30:00.000Z'))
  const user = userEvent.setup()
  const create = vi.fn<ReturnType<typeof useCreateSalesOrder>['mutateAsync']>()
    .mockRejectedValueOnce({ status: 503, message: 'Order service unavailable' })
    .mockResolvedValueOnce({ ...salesOrderFixture, status: 'PENDING', id: 'o2', order_number: 'ORD-002' })
  setupOrderForm(create)

  await user.click(screen.getByRole('button', { name: 'New Order' }))
  await user.click(screen.getByRole('button', { name: 'Create Order' }))
  expect(await screen.findByText('Variant required')).toBeInTheDocument()
  expect(create).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: 'Cancel' }))

  const { dialog, order, quantity, submit } = await fillOrder(user)
  expect(order.queryByText('Channel')).not.toBeInTheDocument()
  await user.click(order.getByRole('button', { name: 'Add Item' }))
  expect(order.getAllByRole('spinbutton')).toHaveLength(6)
  const removeButtons = order.getAllByRole('button', { name: '' })
  await user.click(removeButtons[1])
  expect(order.getAllByRole('spinbutton')).toHaveLength(3)

  await user.click(submit)
  expect(toast.error).toHaveBeenCalledWith('Order service unavailable')
  expect(quantity).toHaveValue(2)
  await user.click(submit)
  expect(create).toHaveBeenLastCalledWith({
    warehouse_id: 'w1', order_date: '2026-03-01T02:30:00.000Z',
    items: [{ product_variant_id: 'v1', quantity: 2, selling_price: 75000, commission_fee: 2500 }],
  })
  await waitFor(() => expect(dialog).not.toBeInTheDocument())
  expect(toast.success).toHaveBeenCalledWith('Sales order created')
})

it.each([
  ['sales_channel_id', 'Each entity needs one unambiguous active manual channel.'],
  ['items', 'Invalid product variant or business entity.'],
])('toasts the server message for a %s rejection, which has no field on the form', async (field, message) => {
  const user = userEvent.setup()
  setupOrderForm(vi.fn().mockRejectedValue({ status: 400, message: 'Validation failed.', fieldErrors: { [field]: message } }))
  const { submit } = await fillOrder(user)

  await user.click(submit)

  expect(toast.error).toHaveBeenCalledWith(message)
})

it('shows a warehouse rejection on the warehouse field', async () => {
  const user = userEvent.setup()
  vi.mocked(toast.error).mockClear()
  setupOrderForm(vi.fn().mockRejectedValue({ status: 400, message: 'Validation failed.', fieldErrors: { warehouse_id: 'Invalid warehouse.' } }))
  const { order, submit } = await fillOrder(user)

  await user.click(submit)

  expect(await order.findByText('Invalid warehouse.')).toBeInTheDocument()
  expect(toast.error).not.toHaveBeenCalled()
})

it('shows each order platform, with a dash when there is none', () => {
  vi.mocked(useAuth).mockReturnValue({ user: null } as never)
  vi.mocked(useSalesOrders).mockReturnValue(querySuccess({
    results: [
      { ...salesOrderFixture, platform: 'TIKTOK' },
      { ...salesOrderFixture, id: 'o2', order_number: 'ORD-002', platform: null },
    ],
    count: 2, next: null, previous: null,
  }))
  renderPage()

  expect(screen.getByRole('row', { name: /ORD-001/ })).toHaveTextContent('TikTok')
  expect(screen.getByRole('row', { name: /ORD-002/ })).not.toHaveTextContent('Manual')
})

it('asks for a warehouse when an order is submitted without one', async () => {
  const user = userEvent.setup()
  setupOrderForm(vi.fn())
  await user.click(screen.getByRole('button', { name: 'New Order' }))
  const order = within(screen.getByRole('dialog', { name: 'New Sales Order' }))
  expect(order.getAllByRole('combobox')[0]).toHaveTextContent('Select warehouse')

  await user.click(order.getByRole('button', { name: 'Create Order' }))

  expect(await order.findByText('Warehouse is required')).toBeInTheDocument()
})

it('closes only the variant picker on the first Escape and the order on the second', async () => {
  const user = userEvent.setup()
  setupOrderForm(vi.fn())
  await user.click(screen.getByRole('button', { name: 'New Order' }))
  const dialog = screen.getByRole('dialog', { name: 'New Sales Order' })
  const order = within(dialog)
  const warehouse = order.getAllByRole('combobox')[0]
  await user.click(warehouse)
  await user.click(screen.getByRole('option', { name: 'Main Warehouse' }))
  const [quantity] = order.getAllByRole('spinbutton')
  await user.clear(quantity)
  await user.type(quantity, '7')
  const trigger = order.getByRole('button', { name: 'Select variant' })
  await user.click(trigger)
  const search = order.getByPlaceholderText('Search name or SKU...')

  await user.keyboard('{Escape}')

  expect(search).not.toBeInTheDocument()
  expect(dialog).toBeInTheDocument()
  expect(warehouse).toHaveTextContent('Main Warehouse')
  expect(quantity).toHaveValue(7)
  expect(trigger).toHaveFocus()

  await user.keyboard('{Escape}')

  await waitFor(() => expect(dialog).not.toBeInTheDocument())
})

it('returns focus to the picker after a pick and keeps the full label in a title', async () => {
  const user = userEvent.setup()
  setupOrderForm(vi.fn())
  const { order } = await fillOrderVariant(user)

  const trigger = order.getByRole('button', { name: 'Shirt · Blue Shirt (SHIRT-B)' })
  expect(trigger).toHaveFocus()
  expect(within(trigger).getByTitle('Shirt · Blue Shirt (SHIRT-B)')).toBeInTheDocument()
})

it('does not offer to create a product from a sales order', async () => {
  const user = userEvent.setup()
  setupOrderForm(vi.fn())
  await user.click(screen.getByRole('button', { name: 'New Order' }))
  const order = within(screen.getByRole('dialog', { name: 'New Sales Order' }))
  await user.click(order.getByRole('button', { name: 'Select variant' }))

  expect(order.getByPlaceholderText('Search name or SKU...')).toBeInTheDocument()
  expect(order.queryByRole('button', { name: /new product/i })).not.toBeInTheDocument()
})
