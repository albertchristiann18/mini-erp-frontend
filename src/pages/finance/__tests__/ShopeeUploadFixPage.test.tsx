import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { expect, it, vi } from 'vitest'
import { apiBaseUrl, registerApiServer } from '../../../test/apiHookTestUtils'
import { server } from '../../../test/mswServer'
import { authSession } from '../../../test/queryHookFixtures'
import ShopeeUploadFixPage from '../ShopeeUploadFixPage'

vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ ...authSession(false), user: { ...authSession(false).user, role: 'finance' } }),
}))
registerApiServer()

it('fixes every held order sharing a SKU with one product pick', async () => {
  let fixed: unknown
  server.use(
    http.get(`${apiBaseUrl}/marketplace-connections/`, () => HttpResponse.json({ next: null, results: [] })),
    http.get(`${apiBaseUrl}/finance/held-orders/`, () => HttpResponse.json(fixed ? { count: 0, results: [] } : { count: 2, results: [
      { channel: 'c1', order_number: 'order-1', unresolved_skus: ['SKU-1'] },
      { channel: 'c2', order_number: 'order-2', unresolved_skus: ['SKU-1'] },
    ] })),
    http.get(`${apiBaseUrl}/product-variants/`, () => HttpResponse.json({ results: [{ id: 'v1', sku_variant_code: 'PRODUCT', name: 'Blue', product_name: 'Shirt' }] })),
    http.post(`${apiBaseUrl}/finance/held-orders/fix/`, async ({ request }) => { fixed = await request.json(); return HttpResponse.json({ created: 2 }) }),
  )
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><MemoryRouter><ShopeeUploadFixPage /></MemoryRouter></QueryClientProvider>)
  const user = userEvent.setup()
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
  server.use(
    http.get(`${apiBaseUrl}/marketplace-connections/`, () => HttpResponse.json({ next: null, results: [] })),
    http.get(`${apiBaseUrl}/finance/held-orders/`, () => HttpResponse.json({ count: 1, results: [
      { channel: 'c1', order_number: 'order-1', unresolved_skus: ['SKU-1'] },
    ] })),
    http.get(`${apiBaseUrl}/product-variants/`, () => HttpResponse.json({ results: [{ id: 'v1', sku_variant_code: 'PRODUCT', name: 'Blue', product_name: 'Shirt' }] })),
    http.post(`${apiBaseUrl}/finance/held-orders/fix/`, () => HttpResponse.json({ created: 0 })),
  )
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><MemoryRouter><ShopeeUploadFixPage /></MemoryRouter></QueryClientProvider>)
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: /fix SKU-1/i }))
  const dialog = within(screen.getByRole('dialog'))
  await user.type(dialog.getByLabelText('Search variants'), 'PRODUCT')
  await user.click(await dialog.findByRole('button', { name: /PRODUCT/ }))
  expect(await dialog.findByText(/Some orders still need a match/)).toBeInTheDocument()
  expect(dialog.getByRole('button', { name: /PRODUCT/ })).toBeEnabled()
})
