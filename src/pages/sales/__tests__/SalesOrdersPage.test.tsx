import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, vi, it, expect } from 'vitest'
import { toast } from '../../../lib/toast'
import { useAuth } from '../../../contexts/AuthContext'
import { useVariantSearch, useWarehouses } from '../../../hooks/api/inventory'
import { authSession, idleMutation, queryError, queryLoading, queryPending, querySuccess } from '../../../test/queryHookFixtures'
import { salesOrderFixture } from '../../../test/salesOrderFixture'
import { normalizeError } from '../../../lib/errors'
import { formatDate } from '../../../lib/utils'
import SalesOrdersPage from '../SalesOrdersPage'

vi.mock('../../../lib/toast', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

vi.mock('../../../hooks/api/useSales', () => ({
  useSalesOrders: vi.fn(),
  useSalesOrder: vi.fn(),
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

import { useSalesOrders, useSalesOrder, useConfirmSalesOrder, useCancelSalesOrder, useCreateSalesOrder } from '../../../hooks/api/useSales'

const mockOrders = [salesOrderFixture]

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

beforeEach(() => {
  vi.mocked(toast.error).mockClear()
  vi.mocked(useSalesOrder).mockReturnValue(queryPending())
  vi.mocked(useAuth).mockReset()
  vi.mocked(useWarehouses).mockReset()
  vi.mocked(useVariantSearch).mockReset()
  vi.mocked(useCreateSalesOrder).mockReset()
  vi.mocked(useConfirmSalesOrder).mockReturnValue(idleMutation())
  vi.mocked(useCancelSalesOrder).mockReturnValue(idleMutation())
})

function renderPage(url = '/sales/orders') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[url]}>
        <SalesOrdersPage />
      </MemoryRouter>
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
  const confirming = within(screen.getByRole('dialog', { name: 'Confirm order' }))
  const confirmSubmit = confirming.getByRole('button', { name: 'Confirm order' })
  await user.click(confirmSubmit)
  expect(toast.error).toHaveBeenLastCalledWith('Failed to confirm order')
  await user.click(confirmSubmit)
  expect(toast.error).toHaveBeenLastCalledWith(reason)
  expect(confirming.getByLabelText(dateLabel)).not.toHaveAccessibleDescription()
  await user.click(confirmSubmit)
  expect(toast.success).toHaveBeenCalledWith('Order confirmed')
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

  await user.click(pending.getByRole('button', { name: 'Cancel' }))
  const cancelling = within(screen.getByRole('dialog', { name: 'Cancel order' }))
  const cancelSubmit = cancelling.getByRole('button', { name: 'Cancel order' })
  await user.click(cancelSubmit)
  expect(toast.error).toHaveBeenLastCalledWith('Failed to cancel order')
  await user.click(cancelSubmit)
  expect(toast.error).toHaveBeenLastCalledWith(reason)
  await user.click(cancelSubmit)
  expect(toast.success).toHaveBeenCalledWith('Order cancelled')
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

const dateLabel = 'Date and time (WIB)'
// 09:15:42.123456 WIB: the seconds are lost by the field, so only the original string keeps them.
const saleDate = '2026-05-01T02:15:42.123456Z'

async function openSaleDialog(action: 'Confirm' | 'Cancel', save: ReturnType<typeof useConfirmSalesOrder>['mutateAsync']) {
  const user = userEvent.setup()
  vi.mocked(useAuth).mockReturnValue(authSession(true))
  vi.mocked(useConfirmSalesOrder).mockReturnValue(idleMutation({ mutateAsync: save }))
  vi.mocked(useCancelSalesOrder).mockReturnValue(idleMutation({ mutateAsync: save }))
  vi.mocked(useSalesOrders).mockReturnValue(querySuccess({
    results: [{ ...salesOrderFixture, status: 'PENDING', order_date: saleDate }], count: 1, next: null, previous: null,
  }))
  renderPage()
  await user.click(screen.getByRole('button', { name: action }))
  const dialog = screen.getByRole('dialog', { name: `${action} order` })
  const view = within(dialog)
  return { user, dialog, date: view.getByLabelText(dateLabel), submit: view.getByRole('button', { name: `${action} order` }) }
}

it('prefills the sale date, focuses it and confirms an untouched date with the exact original value', async () => {
  const save = vi.fn().mockResolvedValue(undefined)
  const { user, dialog, date, submit } = await openSaleDialog('Confirm', save)

  expect(dialog).toHaveTextContent('ORD-001')
  expect(date).toHaveValue('2026-05-01T09:15')
  expect(date).toHaveFocus()
  await user.click(submit)

  expect(save).toHaveBeenCalledWith({ id: 'o1', occurred_at: saleDate })
})

it('leaves the date out when cancelling with the prefilled time', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-06-01T02:30:45.000Z'))
  const save = vi.fn().mockResolvedValue(undefined)
  const { user, date, submit } = await openSaleDialog('Cancel', save)

  expect(date).toHaveValue('2026-06-01T09:30')
  await user.click(submit)

  expect(save.mock.calls[0][0]).toEqual({ id: 'o1' })
  expect(save.mock.calls[0][0]).not.toHaveProperty('occurred_at')
})

it.each(['Confirm', 'Cancel'] as const)('reads an edited date as WIB when the machine is elsewhere (%s)', async action => {
  vi.stubEnv('TZ', 'America/New_York')
  expect(new Date('2026-05-01T00:00:00Z').getTimezoneOffset()).toBe(240)
  const save = vi.fn().mockResolvedValue(undefined)
  const { user, date, submit } = await openSaleDialog(action, save)

  fireEvent.change(date, { target: { value: '2026-05-02T13:45' } })
  await user.click(submit)

  expect(save).toHaveBeenCalledWith({ id: 'o1', occurred_at: '2026-05-02T06:45:00.000Z' })
})

it('refuses a confirmation date before the sale without sending anything', async () => {
  const save = vi.fn()
  const { user, date, submit } = await openSaleDialog('Confirm', save)

  fireEvent.change(date, { target: { value: '2026-05-01T09:14' } })
  date.blur()
  let describedOnFocus: string | null = null
  date.addEventListener('focus', () => { describedOnFocus = date.getAttribute('aria-describedby') })
  await user.click(submit)

  expect(describedOnFocus).toBe('sale-action-date-error')

  expect(date).toHaveAccessibleDescription('Date cannot be before the sale.')
  expect(date).toHaveFocus()
  expect(save).not.toHaveBeenCalled()
})

it('asks for a date when the field was emptied', async () => {
  const save = vi.fn()
  const { user, date, submit } = await openSaleDialog('Cancel', save)

  fireEvent.change(date, { target: { value: '' } })
  await user.click(submit)

  expect(date).toHaveAccessibleDescription('Enter a date and time.')
  expect(date).toHaveFocus()
  expect(save).not.toHaveBeenCalled()
})

it.each([
  ['a closed month', 409, { code: 'period_closed' }, 'This date is in a closed month. Choose a date in an open month.'],
  ['a future date', 400, { error: 'Date cannot be in the future.' }, 'Date cannot be in the future.'],
  ['cancelling before confirmation', 400, { error: 'Date cannot be before the order was confirmed.' }, 'Date cannot be before the order was confirmed.'],
  ['a field error', 400, { occurred_at: ['Datetime has wrong format.'] }, 'Datetime has wrong format.'],
])('shows %s under the date and focuses it', async (_, status, data, message) => {
  const save = vi.fn().mockRejectedValue(normalizeError({ response: { status, data } }))
  const { user, date, submit } = await openSaleDialog('Cancel', save)
  date.blur()
  let describedOnFocus: string | null = null
  date.addEventListener('focus', () => { describedOnFocus = date.getAttribute('aria-describedby') })

  await user.click(submit)

  expect(describedOnFocus).toBe('sale-action-date-error')
  expect(date).toHaveAccessibleDescription(message)
  expect(date).toHaveFocus()
  expect(toast.error).not.toHaveBeenCalled()
})

it('disables the button while the sale is being saved and reports success', async () => {
  let finish: () => void = () => {}
  const { user, submit } = await openSaleDialog('Confirm', vi.fn(() => new Promise<void>(resolve => { finish = resolve })))

  await user.click(submit)

  expect(submit).toBeDisabled()
  await act(async () => { finish() })
  expect(toast.success).toHaveBeenCalledWith('Order confirmed')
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
  expect(vi.mocked(useSalesOrders)).toHaveBeenLastCalledWith('PENDING', 1, true)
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
    last_discounted_unit_price_foreign: null, mirror_of: null,
  }
  vi.mocked(useVariantSearch).mockImplementation(({ search }) => {
    const results = search === 'SHIRT-B' ? [shirt] : []
    return querySuccess({ results, count: results.length, next: null, previous: null })
  })
  vi.mocked(useCreateSalesOrder).mockReturnValue(idleMutation({ mutateAsync: create }))
  vi.mocked(useSalesOrders).mockReturnValue(querySuccess({ results: [], count: 0, next: null, previous: null }))
  renderPage()
}

const emptyPicker = 'Variant, item 1: Select variant'
const pickedShirt = 'Variant, item 1: Shirt · Blue Shirt (SHIRT-B)'
const variantPicker = (row = 1) => screen.getByRole('button', { name: new RegExp(`^Variant, item ${row}:`) })

async function pickShirt(user: ReturnType<typeof userEvent.setup>) {
  await user.click(variantPicker())
  await user.type(screen.getByPlaceholderText('Search name or SKU...'), 'SHIRT-B{Enter}')
  await user.click(screen.getByRole('button', { name: /^Shirt/ }))
}

async function fillOrderVariant(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'New Order' }))
  const dialog = screen.getByRole('dialog', { name: 'New Sales Order' })
  const order = within(dialog)
  await pickShirt(user)
  return { dialog, order }
}

async function fillOrder(user: ReturnType<typeof userEvent.setup>) {
  const { dialog, order } = await fillOrderVariant(user)
  await user.type(order.getByLabelText(/order number/i), 'MP-1001')
  await user.click(order.getAllByRole('combobox')[0])
  await user.click(screen.getByRole('option', { name: 'Main Warehouse' }))
  expect(order.getByRole('button', { name: pickedShirt })).toBeInTheDocument()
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
  await user.click(order.getByRole('button', { name: 'Remove item 2' }))
  expect(order.getAllByRole('spinbutton')).toHaveLength(3)

  await user.click(submit)
  expect(toast.error).toHaveBeenCalledWith('Order service unavailable')
  expect(quantity).toHaveValue(2)
  await user.click(submit)
  expect(create).toHaveBeenLastCalledWith({
    marketplace_order_number: 'MP-1001',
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
  if (field === 'items') expect(variantPicker()).toHaveFocus()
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
  const trigger = order.getByRole('button', { name: emptyPicker })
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

  const trigger = order.getByRole('button', { name: pickedShirt })
  expect(trigger).toHaveFocus()
  expect(within(trigger).getByTitle('Shirt · Blue Shirt (SHIRT-B)')).toBeInTheDocument()
})

it('does not offer to create a product from a sales order', async () => {
  const user = userEvent.setup()
  setupOrderForm(vi.fn())
  await user.click(screen.getByRole('button', { name: 'New Order' }))
  const order = within(screen.getByRole('dialog', { name: 'New Sales Order' }))
  await user.click(order.getByRole('button', { name: emptyPicker }))

  expect(order.getByPlaceholderText('Search name or SKU...')).toBeInTheDocument()
  expect(order.queryByRole('button', { name: /new product/i })).not.toBeInTheDocument()
})

const createdSale = { ...salesOrderFixture, status: 'PENDING' as const, id: 'o2' }
const duplicate = {
  status: 409, message: 'Validation failed.', code: 'duplicate_order_number',
  fieldErrors: { order_id: 'a/1', order_number: 'SO-0009' },
}
const numberField = () => screen.getByLabelText(/order number/i)
const dateField = () => screen.getByLabelText(/sale date \(WIB\)/i)

it.each(['', '   '])('asks for an order number and sends nothing when it is "%s"', async (value) => {
  const user = userEvent.setup()
  const create = vi.fn()
  setupOrderForm(create)
  const { submit } = await fillOrder(user)
  await user.clear(numberField())
  if (value) await user.type(numberField(), value)

  await user.click(submit)

  expect(await screen.findByText('Order number is required')).toBeInTheDocument()
  expect(numberField()).toHaveAccessibleDescription('Order number is required')
  expect(numberField()).toBeInvalid()
  expect(numberField()).toHaveFocus()
  expect(create).not.toHaveBeenCalled()
})

it('starts on the order number when the form opens', async () => {
  const user = userEvent.setup()
  setupOrderForm(vi.fn())

  await user.click(screen.getByRole('button', { name: 'New Order' }))

  expect(numberField()).toHaveFocus()
})

it('prefills the sale date with the current WIB time each time the form opens', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-03-01T20:30:45.000Z'))
  const user = userEvent.setup()
  setupOrderForm(vi.fn())
  await user.click(screen.getByRole('button', { name: 'New Order' }))
  expect(dateField()).toHaveValue('2026-03-02T03:30')
  await user.click(screen.getByRole('button', { name: 'Cancel' }))

  vi.setSystemTime(new Date('2026-03-05T01:05:00.000Z'))
  await user.click(screen.getByRole('button', { name: 'New Order' }))

  expect(dateField()).toHaveValue('2026-03-05T08:05')
})

it('sends the trimmed order number and the chosen WIB time as an instant', async () => {
  const user = userEvent.setup()
  const create = vi.fn<ReturnType<typeof useCreateSalesOrder>['mutateAsync']>().mockResolvedValue(createdSale)
  setupOrderForm(create)
  const { submit } = await fillOrder(user)
  await user.clear(numberField())
  await user.type(numberField(), '  MP-77  ')
  fireEvent.change(dateField(), { target: { value: '2026-01-01T03:00' } })

  await user.click(submit)

  expect(create).toHaveBeenCalledWith(expect.objectContaining({
    marketplace_order_number: 'MP-77', order_date: '2025-12-31T20:00:00.000Z',
  }))
})

it('asks for a sale date when it is cleared', async () => {
  const user = userEvent.setup()
  const create = vi.fn()
  setupOrderForm(create)
  const { submit } = await fillOrder(user)
  fireEvent.change(dateField(), { target: { value: '' } })

  await user.click(submit)

  expect(await screen.findByText('Sale date is required')).toBeInTheDocument()
  expect(dateField()).toHaveFocus()
  expect(create).not.toHaveBeenCalled()
})

it('links a duplicate order number to the existing sale until the number is edited', async () => {
  const user = userEvent.setup()
  setupOrderForm(vi.fn().mockRejectedValue(duplicate))
  const { submit } = await fillOrder(user)

  await user.click(submit)

  const link = await screen.findByRole('link', { name: 'View sale' })
  expect(link).toHaveAttribute('href', '/sales/orders?order=a%2F1')
  expect(link).toHaveAttribute('target', '_blank')
  expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  expect(numberField()).toHaveAccessibleDescription('This order number is already used by SO-0009. View sale')
  expect(numberField()).toHaveFocus()
  expect(numberField()).toHaveValue('MP-1001')
  expect(toast.error).not.toHaveBeenCalled()

  await user.type(numberField(), '2')

  expect(screen.queryByRole('link', { name: 'View sale' })).not.toBeInTheDocument()
  expect(screen.queryByText(/already used/)).not.toBeInTheDocument()
})

it('drops the duplicate message when the form is closed and reopened', async () => {
  const user = userEvent.setup()
  setupOrderForm(vi.fn().mockRejectedValue(duplicate))
  const { submit } = await fillOrder(user)
  await user.click(submit)
  await screen.findByRole('link', { name: 'View sale' })

  await user.click(screen.getByRole('button', { name: 'Cancel' }))
  await user.click(screen.getByRole('button', { name: 'New Order' }))

  expect(screen.queryByRole('link', { name: 'View sale' })).not.toBeInTheDocument()
  expect(numberField()).toHaveValue('')
})

it('toasts a network failure', async () => {
  const user = userEvent.setup()
  setupOrderForm(vi.fn().mockRejectedValue({ status: 0, message: 'Network error. Please check your connection.' }))
  const { submit } = await fillOrder(user)

  await user.click(submit)

  expect(toast.error).toHaveBeenCalledWith('Network error. Please check your connection.')
})

it('shows field rejections on their fields, toasts the rest and focuses the first field', async () => {
  const user = userEvent.setup()
  setupOrderForm(vi.fn().mockRejectedValue({
    status: 400, message: 'Validation failed.',
    fieldErrors: {
      items: 'Invalid product.', warehouse_id: 'Invalid warehouse.',
      order_date: 'Invalid date.', marketplace_order_number: 'Too long.',
    },
  }))
  const { submit } = await fillOrder(user)

  await user.click(submit)

  expect(await screen.findByText('Too long.')).toBeInTheDocument()
  expect(screen.getByText('Invalid date.')).toBeInTheDocument()
  expect(screen.getByText('Invalid warehouse.')).toBeInTheDocument()
  expect(toast.error).toHaveBeenCalledExactlyOnceWith('Invalid product.')
  expect(numberField()).toHaveFocus()
})

it('focuses the warehouse when the server rejects only it', async () => {
  const user = userEvent.setup()
  setupOrderForm(vi.fn().mockRejectedValue({ status: 400, message: 'Validation failed.', fieldErrors: { warehouse_id: 'Invalid warehouse.' } }))
  const { submit } = await fillOrder(user)

  await user.click(submit)

  await waitFor(() => expect(screen.getByRole('combobox', { name: /warehouse/i })).toHaveFocus())
})

it('focuses the warehouse ahead of invalid items', async () => {
  const user = userEvent.setup()
  setupOrderForm(vi.fn())
  await user.click(screen.getByRole('button', { name: 'New Order' }))
  await user.type(numberField(), 'MP-1')
  await user.clear(screen.getAllByRole('spinbutton')[0])

  await user.click(screen.getByRole('button', { name: 'Create Order' }))

  await waitFor(() => expect(screen.getByRole('combobox', { name: /warehouse/i })).toHaveFocus())
})

it('focuses the warehouse when only it is missing', async () => {
  const user = userEvent.setup()
  setupOrderForm(vi.fn())
  await user.click(screen.getByRole('button', { name: 'New Order' }))
  await user.type(numberField(), 'MP-1')
  await pickShirt(user)

  await user.click(screen.getByRole('button', { name: 'Create Order' }))

  await waitFor(() => expect(screen.getByRole('combobox', { name: /warehouse/i })).toHaveFocus())
  expect(screen.getByText('Warehouse is required')).toBeInTheDocument()
})

it('focuses the first invalid item field when the fields above it are fine', async () => {
  const user = userEvent.setup()
  setupOrderForm(vi.fn())
  const { submit, quantity } = await fillOrder(user)
  await user.clear(quantity)

  await user.click(submit)

  await waitFor(() => expect(quantity).toHaveFocus())
})

it('focuses a missing variant when everything else is filled', async () => {
  const user = userEvent.setup()
  const create = vi.fn()
  setupOrderForm(create)
  await user.click(screen.getByRole('button', { name: 'New Order' }))
  await user.type(numberField(), 'MP-1')
  await user.click(screen.getByRole('combobox', { name: /warehouse/i }))
  await user.click(screen.getByRole('option', { name: 'Main Warehouse' }))

  await user.click(screen.getByRole('button', { name: 'Create Order' }))

  const variant = screen.getByRole('button', { name: emptyPicker })
  await waitFor(() => expect(variant).toHaveFocus())
  expect(variant).toBeInvalid()
  expect(variant).toHaveAccessibleDescription('Variant required')
  expect(create).not.toHaveBeenCalled()

  await user.click(variant)
  expect(variant).toBeInvalid()
  expect(variant).toHaveAccessibleDescription('Variant required')
  await user.keyboard('{Escape}')

  await pickShirt(user)

  expect(variant).toHaveAccessibleName(pickedShirt)
  await waitFor(() => expect(variant).not.toBeInvalid())
  expect(variant).not.toHaveAccessibleDescription()
})

it('names every item row and keeps each error on its own row after a removal', async () => {
  const user = userEvent.setup()
  setupOrderForm(vi.fn())
  const { order, submit } = await fillOrder(user)
  await user.click(order.getByRole('button', { name: 'Add Item' }))
  await user.clear(order.getByRole('spinbutton', { name: 'Qty, item 2' }))
  expect(variantPicker(2)).toBeInTheDocument()
  expect(order.getByRole('spinbutton', { name: 'Sell Price, item 2' })).toBeInTheDocument()
  expect(order.getByRole('spinbutton', { name: 'Mkt Fee, item 2' })).toBeInTheDocument()
  await user.click(submit)
  await waitFor(() => expect(order.getByRole('spinbutton', { name: 'Qty, item 2' })).toBeInvalid())
  expect(order.getByRole('spinbutton', { name: 'Qty, item 2' })).toHaveAccessibleDescription(/.+/)
  expect(order.getByRole('spinbutton', { name: 'Qty, item 1' })).not.toHaveAccessibleDescription()

  await user.click(order.getByRole('button', { name: 'Remove item 1' }))

  const quantity = order.getByRole('spinbutton', { name: 'Qty, item 1' })
  expect(quantity).toBeInvalid()
  expect(quantity).toHaveAccessibleDescription(/.+/)
  const ids = Array.from(document.querySelectorAll('[id]'), element => element.id)
  expect(new Set(ids).size).toBe(ids.length)
})

it('says an item is needed and focuses Add Item when every row was removed', async () => {
  const user = userEvent.setup()
  const create = vi.fn()
  setupOrderForm(create)
  const { order, submit } = await fillOrder(user)
  await user.click(order.getByRole('button', { name: 'Remove item 1' }))

  await user.click(submit)

  expect(await order.findByText('At least one item required')).toBeInTheDocument()
  expect(order.getByRole('button', { name: 'Add Item' })).toHaveFocus()
  expect(order.getByRole('button', { name: 'Add Item' })).toHaveAccessibleDescription('At least one item required')
  expect(create).not.toHaveBeenCalled()
})

it('disables save while the order is being saved', async () => {
  const user = userEvent.setup()
  let finish: (value: typeof createdSale) => void = () => {}
  setupOrderForm(vi.fn(() => new Promise<typeof createdSale>(resolve => { finish = resolve })))
  const { order, submit } = await fillOrder(user)

  await user.click(submit)

  expect(order.getByRole('button', { name: 'Creating...' })).toBeDisabled()
  await act(async () => { finish(createdSale) })
})

it('shows only the linked sale and returns to the list with "Show all orders"', async () => {
  const user = userEvent.setup()
  const sale = { ...salesOrderFixture, id: 'o9', order_number: 'SO-0009' }
  Reflect.deleteProperty(sale, 'platform') // the detail endpoint sends none
  vi.mocked(useSalesOrders).mockReturnValue(querySuccess({ results: mockOrders, count: 41, next: null, previous: null }))
  vi.mocked(useSalesOrder).mockReturnValue(querySuccess(sale))
  renderPage('/sales/orders?order=o9')

  expect(useSalesOrder).toHaveBeenCalledWith('o9')
  expect(useSalesOrders).toHaveBeenLastCalledWith(undefined, 1, false)
  expect(screen.getByRole('row', { name: /SO-0009/ })).toHaveTextContent('—')
  expect(screen.queryByText('ORD-001')).not.toBeInTheDocument()
  expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
  expect(screen.queryByText('41 orders')).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Next' })).not.toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Show all orders' }))

  expect(screen.getByText('ORD-001')).toBeInTheDocument()
  expect(screen.queryByText('SO-0009')).not.toBeInTheDocument()
  expect(screen.getByText('41 orders')).toBeInTheDocument()
})

it('shows loading while the linked sale is fetched', () => {
  vi.mocked(useSalesOrders).mockReturnValue(queryPending())
  vi.mocked(useSalesOrder).mockReturnValue(queryLoading())
  renderPage('/sales/orders?order=o9')

  expect(screen.getByRole('status', { name: /loading/i })).toBeInTheDocument()
})

it('lets the user retry or leave when the linked sale cannot be loaded', async () => {
  const user = userEvent.setup()
  const refetch = vi.fn()
  vi.mocked(useSalesOrders).mockReturnValue(querySuccess({ results: [], count: 0, next: null, previous: null }))
  vi.mocked(useSalesOrder).mockReturnValue(queryError({ status: 404, message: 'Not found.' } as never, refetch))
  renderPage('/sales/orders?order=nope')

  expect(screen.getByRole('alert')).toHaveTextContent('Not found.')
  await user.click(screen.getByRole('button', { name: /retry/i }))
  expect(refetch).toHaveBeenCalled()
  expect(screen.getByRole('button', { name: 'Show all orders' })).toBeInTheDocument()
})

it('shows the typed number under the generated one, and nothing extra when it is blank or the same', () => {
  vi.mocked(useSalesOrders).mockReturnValue(querySuccess({
    results: [
      { ...salesOrderFixture, marketplace_order_number: 'MP-2001' },
      { ...salesOrderFixture, id: 'o2', order_number: 'ORD-002', marketplace_order_number: '   ' },
      { ...salesOrderFixture, id: 'o3', order_number: 'ORD-003', marketplace_order_number: 'ORD-003' },
    ],
    count: 3, next: null, previous: null,
  }))
  renderPage()

  const typed = screen.getByText('MP-2001')
  expect(typed.closest('td')).toHaveTextContent('ORD-001')
  for (const number of ['ORD-002', 'ORD-003']) {
    const cell = screen.getByRole('cell', { name: number })
    expect(cell.textContent).toBe(number)
    expect(cell.children).toHaveLength(0)
  }
})

it('dates an order by its sale date, not the day it was entered', () => {
  const order = { ...salesOrderFixture, order_date: '2026-12-05T03:00:00Z', cdate: '2026-12-30T03:00:00Z' }
  vi.mocked(useSalesOrders).mockReturnValue({
    data: { results: [order], count: 1, next: null, previous: null },
    isLoading: false, isError: false, error: null, refetch: vi.fn(),
  } as never)
  renderPage()

  const row = screen.getByRole('row', { name: /ORD-001/ })
  expect(row).toHaveTextContent(formatDate(order.order_date))
  expect(row).not.toHaveTextContent(formatDate(order.cdate))
})
