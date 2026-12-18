import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { http as apiHttp } from '../../../lib/http'
import { apiBaseUrl, registerApiServer } from '../../../test/apiHookTestUtils'
import { server } from '../../../test/mswServer'
import { authSession } from '../../../test/queryHookFixtures'
import ShopeeUploadsPage from '../ShopeeUploadsPage'

const auth = vi.hoisted(() => ({ role: 'finance' }))
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ ...authSession(false), user: { ...authSession(false).user, role: auth.role } }),
}))

registerApiServer()
beforeEach(() => server.use(http.get(`${apiBaseUrl}/finance/held-orders/`, () => HttpResponse.json({ count: 0, results: [] }))))
afterEach(() => { vi.restoreAllMocks(); auth.role = 'finance' })

it('uploads a Data Pesanan file for the selected Shopee channel and shows the result', async () => {
  const post = vi.spyOn(apiHttp, 'post').mockResolvedValueOnce({ created: 2, updated: 3, held: 0, mismatches: 4 })
  server.use(
    http.get(`${apiBaseUrl}/marketplace-connections/`, () => HttpResponse.json({
      count: 1, next: null, previous: null,
      results: [{ id: 'channel-1', display_name: 'Shop One', platform: 'SHOPEE', is_active: true }],
    })),
    http.get(`${apiBaseUrl}/finance/held-orders/`, () => HttpResponse.json({ count: 0, results: [] })),
    http.get(`${apiBaseUrl}/finance/uploads/shopee/penghasilan/holds/`, () => HttpResponse.json([])),
  )
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><MemoryRouter><ShopeeUploadsPage /></MemoryRouter></QueryClientProvider>)

  const user = userEvent.setup()
  await screen.findByRole('option', { name: 'Shop One' })
  await user.selectOptions(screen.getByLabelText('Channel'), 'channel-1')
  await user.upload(screen.getByLabelText('Data Pesanan file'), new File(['orders'], 'orders.xlsx'))
  await user.click(screen.getByRole('button', { name: 'Upload Data Pesanan' }))

  await waitFor(() => expect(post).toHaveBeenCalled())
  expect(post.mock.calls[0][0]).toBe('/finance/uploads/shopee/pesanan/')
  const uploaded = post.mock.calls[0][1] as FormData
  expect(uploaded.get('channel')).toBe('channel-1')
  expect((uploaded.get('file') as File).name).toBe('orders.xlsx')
  expect(await screen.findByText(/created: 2/i)).toBeInTheDocument()
  expect(screen.getByText(/updated: 3/i)).toBeInTheDocument()
  expect(screen.getByText(/held: 0/i)).toBeInTheDocument()
  expect(screen.getByText(/mismatches: 4/i)).toBeInTheDocument()
})

it('shows the held count and a Fix link after uploading without opening a picker', async () => {
  auth.role = 'finance'
  vi.spyOn(apiHttp, 'post').mockResolvedValueOnce({ created: 0, updated: 0, held: 1, mismatches: 0 })
  server.use(
    http.get(`${apiBaseUrl}/marketplace-connections/`, () => HttpResponse.json({ next: null, results: [{ id: 'c1', display_name: 'Shop', platform: 'SHOPEE', is_active: true }] })),
    http.get(`${apiBaseUrl}/finance/held-orders/`, () => HttpResponse.json({ count: 0, results: [] })),
    http.get(`${apiBaseUrl}/finance/uploads/shopee/penghasilan/holds/`, () => HttpResponse.json([])),
  )
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><MemoryRouter><ShopeeUploadsPage /></MemoryRouter></QueryClientProvider>)
  const user = userEvent.setup()
  await screen.findByRole('option', { name: 'Shop' })
  expect(screen.queryByRole('link', { name: /fix held orders/i })).toBeNull()
  await user.selectOptions(screen.getByLabelText('Channel'), 'c1')
  await user.upload(screen.getByLabelText('Data Pesanan file'), new File(['orders'], 'orders.xlsx'))
  await user.click(screen.getByRole('button', { name: 'Upload Data Pesanan' }))
  expect(await screen.findByText(/held: 1/i)).toBeInTheDocument()
  expect(screen.getByRole('link', { name: /fix held orders/i })).toHaveAttribute('href', '/finance/shopee-uploads/fix')
  await waitFor(() => expect(screen.getByRole('button', { name: 'Upload Data Pesanan' })).toBeEnabled())
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('uploads Data Penghasilan and displays the counts', async () => {
  auth.role = 'finance'
  const post = vi.spyOn(apiHttp, 'post').mockResolvedValueOnce({ created: 5, updated: 0, held: 0, mismatches: 0 })
  server.use(
    http.get(`${apiBaseUrl}/marketplace-connections/`, () => HttpResponse.json({ next: null, results: [{ id: 'c1', display_name: 'Shop', platform: 'SHOPEE', is_active: true }] })),
    http.get(`${apiBaseUrl}/finance/uploads/shopee/penghasilan/holds/`, () => HttpResponse.json([])),
  )
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><MemoryRouter><ShopeeUploadsPage /></MemoryRouter></QueryClientProvider>)
  const user = userEvent.setup()
  await screen.findByRole('option', { name: 'Shop' })
  await user.selectOptions(screen.getByLabelText('Channel'), 'c1')
  await user.upload(screen.getByLabelText('Data Penghasilan file'), new File(['income'], 'income.xlsx'))
  await user.click(screen.getByRole('button', { name: 'Upload Data Penghasilan' }))
  await waitFor(() => expect(post).toHaveBeenCalled())
  expect(post.mock.calls[0][0]).toBe('/finance/uploads/shopee/penghasilan/')
  const uploaded = post.mock.calls[0][1] as FormData
  expect(uploaded.get('channel')).toBe('c1')
  expect((uploaded.get('file') as File).name).toBe('income.xlsx')
  expect(await screen.findByText(/created: 5/i)).toBeInTheDocument()
})

it('lets an admin resolve an adjustment with a reason and category but cannot override an unknown order', async () => {
  auth.role = 'admin'
  let payload: unknown
  server.use(
    http.get(`${apiBaseUrl}/marketplace-connections/`, () => HttpResponse.json({ next: null, results: [] })),
    http.get(`${apiBaseUrl}/finance/uploads/shopee/penghasilan/holds/`, () => HttpResponse.json([
      { id: 'h1', channel: 'c1', order_number: 'order-1', hold_details: [{ type: 'unknown_adjustment', amount: '100' }] },
      { id: 'h2', channel: 'c1', order_number: 'order-2', hold_details: [{ type: 'unknown_order' }] },
    ])),
    http.post(`${apiBaseUrl}/finance/uploads/shopee/penghasilan/holds/h1/resolve/`, async ({ request }) => {
      payload = await request.json()
      return HttpResponse.json({ detail: 'Could not resolve' }, { status: 400 })
    }),
  )
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><MemoryRouter><ShopeeUploadsPage /></MemoryRouter></QueryClientProvider>)
  const user = userEvent.setup()
  expect(await screen.findByText('Unknown order')).toBeInTheDocument()
  expect(screen.getByText('Upload Data Pesanan to clear the unknown order.')).toBeInTheDocument()
  expect(screen.getAllByRole('button', { name: 'Resolve' })).toHaveLength(1)
  await user.type(screen.getByLabelText('Reason'), 'Correct adjustment')
  await user.selectOptions(screen.getByLabelText('Category'), 'MARKETING')
  await user.click(screen.getByRole('button', { name: 'Resolve' }))
  await waitFor(() => expect(payload).toEqual({ reason: 'Correct adjustment', category: 'MARKETING' }))
  expect(await screen.findByText(/Could not resolve/i)).toBeInTheDocument()
  expect(screen.getByLabelText('Reason')).toHaveValue('Correct adjustment')
})

it('shows blockers to finance users without a resolve action', async () => {
  auth.role = 'finance'
  server.use(
    http.get(`${apiBaseUrl}/marketplace-connections/`, () => HttpResponse.json({ next: null, results: [] })),
    http.get(`${apiBaseUrl}/finance/uploads/shopee/penghasilan/holds/`, () => HttpResponse.json([
      { id: 'h1', channel: 'c1', order_number: 'order-1', hold_details: [{ type: 'price_mismatch', amount: '100' }] },
    ])),
  )
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><MemoryRouter><ShopeeUploadsPage /></MemoryRouter></QueryClientProvider>)
  expect(await screen.findByText(/Price mismatch/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Resolve' })).toBeNull()
})
