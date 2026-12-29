import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse, type RequestHandler } from 'msw'
import { expect, it, vi } from 'vitest'
import { apiBaseUrl, createQueryWrapper, registerApiServer } from '../../../test/apiHookTestUtils'
import { server } from '../../../test/mswServer'
import { authSession } from '../../../test/queryHookFixtures'
import type { HeldShopeeOrder } from '../../../types/finance'
import ShopeeUploadFixPage from '../ShopeeUploadFixPage'

vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ ...authSession(false), user: { ...authSession(false).user, role: 'finance' } }),
}))
registerApiServer()

// Handlers passed in come first, so they win over the defaults.
function renderFixPage(...handlers: RequestHandler[]) {
  server.use(
    ...handlers,
    http.get(`${apiBaseUrl}/marketplace-connections/`, () => HttpResponse.json({ next: null, results: [] })),
    http.get(`${apiBaseUrl}/product-variants/`, () => HttpResponse.json({ results: [{ id: 'v1', sku_variant_code: 'PRODUCT', name: 'Blue', product_name: 'Shirt' }] })),
  )
  render(<MemoryRouter><ShopeeUploadFixPage /></MemoryRouter>, { wrapper: createQueryWrapper() })
  return userEvent.setup()
}

const heldOrder = (order_number: string, sku = 'SKU-1', channel = 'c1'): HeldShopeeOrder => ({ channel, order_number, unresolved_skus: [sku] })

it('fixes every held order sharing a SKU with one product pick', async () => {
  let fixed: unknown
  const user = renderFixPage(
    http.get(`${apiBaseUrl}/marketplace-connections/`, () => HttpResponse.json({ next: null, results: [] })),
    http.get(`${apiBaseUrl}/finance/held-orders/`, () => HttpResponse.json(fixed ? { count: 0, results: [] } : { count: 2, results: [
      { channel: 'c1', order_number: 'order-1', unresolved_skus: ['SKU-1'] },
      { channel: 'c2', order_number: 'order-2', unresolved_skus: ['SKU-1'] },
    ] })),
    http.post(`${apiBaseUrl}/finance/held-orders/fix/`, async ({ request }) => { fixed = await request.json(); return HttpResponse.json({ created: 2, skipped: [] }) }),
  )
  expect(await screen.findByText(/order-1/)).toBeInTheDocument()
  expect(screen.getByText(/order-2/)).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: /fix SKU-1/i }))
  const dialog = within(screen.getByRole('dialog'))
  await user.type(dialog.getByLabelText('Search variants'), 'PRODUCT')
  await user.click(await dialog.findByRole('button', { name: /PRODUCT/ }))
  await waitFor(() => expect(fixed).toEqual({ sku: 'SKU-1', product: 'v1' }))
  await waitFor(() => expect(screen.queryByText(/order-1/)).toBeNull())
  expect(screen.queryByText(/order-2/)).toBeNull()
})

it('keeps the picker open when a variant does not clear all held orders', async () => {
  const user = renderFixPage(
    http.get(`${apiBaseUrl}/marketplace-connections/`, () => HttpResponse.json({ next: null, results: [] })),
    http.get(`${apiBaseUrl}/finance/held-orders/`, () => HttpResponse.json({ count: 1, results: [
      { channel: 'c1', order_number: 'order-1', unresolved_skus: ['SKU-1'] },
    ] })),
    http.post(`${apiBaseUrl}/finance/held-orders/fix/`, () => HttpResponse.json({ created: 0, skipped: [] })),
  )
  await user.click(await screen.findByRole('button', { name: /fix SKU-1/i }))
  const dialog = within(screen.getByRole('dialog'))
  await user.type(dialog.getByLabelText('Search variants'), 'PRODUCT')
  await user.click(await dialog.findByRole('button', { name: /PRODUCT/ }))
  expect(await dialog.findByText(/Some orders still need a match/)).toBeInTheDocument()
  expect(dialog.getByRole('button', { name: /PRODUCT/ })).toBeEnabled()
})

async function match(user: ReturnType<typeof userEvent.setup>, sku = 'SKU-1') {
  await user.click(await screen.findByRole('button', { name: `Fix ${sku}` }))
  const dialog = within(screen.getByRole('dialog'))
  await user.type(dialog.getByLabelText('Search variants'), 'PRODUCT')
  await user.click(await dialog.findByRole('button', { name: /PRODUCT/ }))
}

const skippedTable = () => screen.findByRole('table', { name: 'Skipped orders' })

it('closes the picker and lists the orders that are still held when every one was skipped', async () => {
  server.use(
    http.get(`${apiBaseUrl}/finance/held-orders/`, () => HttpResponse.json({ count: 2, results: [heldOrder('order-1'), heldOrder('order-1', 'SKU-1', 'c2')] })),
    http.post(`${apiBaseUrl}/finance/held-orders/fix/`, () => HttpResponse.json({ created: 0, skipped: [
      { order_number: 'order-1', reason: 'The month is closed.' },
      { order_number: 'order-1', reason: 'Not enough stock.' },
    ] })),
  )
  const user = renderFixPage()
  await match(user)
  const table = within(await skippedTable())
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(table.getByRole('row', { name: 'order-1 The month is closed.' })).toBeInTheDocument()
  expect(table.getByRole('row', { name: 'order-1 Not enough stock.' })).toBeInTheDocument()
  expect(screen.getByText('These orders are still held')).toBeInTheDocument()
  expect(screen.queryByText(/Correct the SKU/)).toBeNull()
})

it('lists only the skipped order when the other held order was created', async () => {
  let fixed = false
  server.use(
    http.get(`${apiBaseUrl}/finance/held-orders/`, () => HttpResponse.json(fixed
      ? { count: 1, results: [heldOrder('order-2')] }
      : { count: 2, results: [heldOrder('order-1'), heldOrder('order-2')] })),
    http.post(`${apiBaseUrl}/finance/held-orders/fix/`, () => { fixed = true; return HttpResponse.json({ created: 1, skipped: [{ order_number: 'order-2', reason: 'Not enough stock.' }] }) }),
  )
  const user = renderFixPage()
  await match(user)
  const table = within(await skippedTable())
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(table.getByRole('row', { name: 'order-2 Not enough stock.' })).toBeInTheDocument()
  expect(table.queryByText('order-1')).toBeNull()
})

it('shows the skipped orders after a failed refresh is retried', async () => {
  let broken = false
  server.use(
    http.get(`${apiBaseUrl}/finance/held-orders/`, () => broken
      ? HttpResponse.json({ detail: 'Unavailable' }, { status: 500 })
      : HttpResponse.json({ count: 1, results: [heldOrder('order-1')] })),
    http.post(`${apiBaseUrl}/finance/held-orders/fix/`, () => { broken = true; return HttpResponse.json({ created: 0, skipped: [{ order_number: 'order-1', reason: 'The month is closed.' }] }) }),
  )
  const user = renderFixPage()
  await match(user)
  const retry = await screen.findByRole('button', { name: 'Retry refresh' })
  broken = false
  await user.click(retry)
  const table = within(await skippedTable())
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(table.getByRole('row', { name: 'order-1 The month is closed.' })).toBeInTheDocument()
})

it('replaces the earlier skipped list after a second match', async () => {
  server.use(
    http.get(`${apiBaseUrl}/finance/held-orders/`, () => HttpResponse.json({ count: 2, results: [heldOrder('order-1'), heldOrder('order-2', 'SKU-2')] })),
    http.post(`${apiBaseUrl}/finance/held-orders/fix/`, async ({ request }) => {
      const { sku } = await request.json() as { sku: string }
      return HttpResponse.json({ created: 0, skipped: [{ order_number: sku === 'SKU-1' ? 'order-1' : 'order-2', reason: 'Not enough stock.' }] })
    }),
  )
  const user = renderFixPage()
  await match(user)
  expect(within(await skippedTable()).getByText('order-1')).toBeInTheDocument()
  await match(user, 'SKU-2')
  await waitFor(async () => expect(within(await skippedTable()).getByText('order-2')).toBeInTheDocument())
  expect(within(await skippedTable()).queryByText('order-1')).toBeNull()
})
