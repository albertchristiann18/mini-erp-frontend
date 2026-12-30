import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { it, expect, vi } from 'vitest'
import { apiBaseUrl, registerApiServer } from '../../../test/apiHookTestUtils'
import { server } from '../../../test/mswServer'
import { authSession } from '../../../test/queryHookFixtures'
import CogsRegistersPage from '../CogsRegistersPage'

vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => authSession(false),
}))

registerApiServer()

const saleRow = {
  id: 'item-1', event: 'SALE', occurred_at: '2026-02-01T12:00:00Z', refund: null, confirmed: '2026-02-01T12:00:00Z',
  order_id: 'order-1', order_number: 'ORD-123', marketplace_order_number: null, channel: 'shop-1', sku: 'SKU-123', quantity: 2, cogs_per_unit: '200',
  cogs: '400', gross: '1000', fifo_layers: [], fifo_layers_complete: true, entity: 'entity-1', status: 'OPEN',
}

function renderPage(kind: 'sales' | 'endorse', url: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[url]}><CogsRegistersPage kind={kind} /></MemoryRouter></QueryClientProvider>)
}

it('loads sales for the selected report scope, period, channel and owner', async () => {
  let requestUrl = ''
  server.use(
    http.get(`${apiBaseUrl}/finance/scopes/`, () => HttpResponse.json({ brands: [], entities: [{ id: 'entity-1', name: 'Entity One', brand_id: 'brand-1' }] })),
    http.get(`${apiBaseUrl}/finance/cogs-sales/`, ({ request }) => {
      requestUrl = request.url
      return HttpResponse.json({
        count: 1, next: null, previous: null, scope: 'company',
        period: { start: '2026-01-25T22:00:00+07:00', end: '2026-02-25T22:00:00+07:00' }, statuses: [],
        summary: { confirmed_gross: '1000', confirmed_cogs: '400', cancellation_gross: '0', cancellation_cogs: '0', returned_cogs: '0', pre_go_live_release_gross: '0', pre_go_live_release_cogs: '0', gross: '1000', cogs: '400', refunds: '100' },
        results: [{ ...saleRow, fifo_layers_complete: false }],
      })
    }),
  )
  renderPage('sales', '/finance/cogs-sales?scope=company&period=2026-02&channel=shop-1&entity=entity-1')

  expect(await screen.findByText('ORD-123')).toBeInTheDocument()
  expect(screen.getByText('SKU-123')).toBeInTheDocument()
  const params = new URL(requestUrl).searchParams
  expect(Object.fromEntries(params)).toMatchObject({ scope: 'company', period: '2026-02', channel: 'shop-1', entity: 'entity-1' })
})

it('shows and filters sales by entity in company scope, switched-off entities included', async () => {
  const requests: URL[] = []
  server.use(
    http.get(`${apiBaseUrl}/finance/cutoff/`, () => HttpResponse.json({ cutoff_day: 25, cutoff_time: '22:00:00' })),
    http.get(`${apiBaseUrl}/marketplace-connections/`, () => HttpResponse.json({ next: null, results: [] })),
    http.get(`${apiBaseUrl}/finance/scopes/`, () => HttpResponse.json({ brands: [], entities: [{ id: 'entity-1', name: 'Example Entity', brand_id: 'brand-1', is_active: true }, { id: 'entity-2', name: 'Closed Entity', brand_id: 'brand-1', is_active: false }] })),
    http.get(`${apiBaseUrl}/finance/cogs-sales/`, ({ request }) => {
      requests.push(new URL(request.url))
      return HttpResponse.json({
        count: 1, next: null, previous: null, scope: 'company', period: { start: '', end: '' }, statuses: [],
        summary: { confirmed_gross: '1000', confirmed_cogs: '400', cancellation_gross: '0', cancellation_cogs: '0', returned_cogs: '0', pre_go_live_release_gross: '0', pre_go_live_release_cogs: '0', gross: '1000', cogs: '400', refunds: '0' },
        results: [{ ...saleRow, fifo_layers_complete: false }],
      })
    }),
  )
  renderPage('sales', '/finance/cogs-sales?scope=company&period=2026-02')

  expect(await screen.findByText('ORD-123')).toBeInTheDocument()
  expect(screen.getByRole('columnheader', { name: 'Entity' })).toBeInTheDocument()
  expect(screen.getByText('Example Entity', { selector: 'td' })).toBeInTheDocument()
  expect(within(screen.getByLabelText('Entity')).getByRole('option', { name: 'Closed Entity' })).toBeInTheDocument()
  await userEvent.selectOptions(screen.getByLabelText('Entity'), 'entity-1')
  await waitFor(() => expect(Object.fromEntries(requests.at(-1)!.searchParams)).toMatchObject({ scope: 'company', entity: 'entity-1' }))
})

it('shows sales totals and available FIFO layers, and preserves owner when filtering and paging', async () => {
  const requests: URL[] = []
  server.use(
    http.get(`${apiBaseUrl}/finance/scopes/`, () => HttpResponse.json({ brands: [], entities: [{ id: 'entity-1', name: 'Entity One', brand_id: 'brand-1' }] })),
    http.get(`${apiBaseUrl}/marketplace-connections/`, () => HttpResponse.json({ next: null, results: [{ id: 'shop-1', display_name: 'Shop One' }] })),
    http.get(`${apiBaseUrl}/finance/cogs-sales/`, ({ request }) => {
      requests.push(new URL(request.url))
      return HttpResponse.json({
        count: 2, next: requests.at(-1)?.searchParams.get('page') === '2' ? null : 'next', previous: null,
        scope: 'company', period: { start: '', end: '' }, statuses: [],
        summary: { confirmed_gross: '1000', confirmed_cogs: '400', cancellation_gross: '0', cancellation_cogs: '0', returned_cogs: '0', pre_go_live_release_gross: '0', pre_go_live_release_cogs: '0', gross: '1000', cogs: '400', refunds: '100' },
        results: [{ ...saleRow, fifo_layers: [{ id: 'layer-1', quantity: 1, cogs_per_unit: '200', cogs: '200' }], fifo_layers_complete: false, status: 'CLOSED' }],
      })
    }),
  )
  renderPage('sales', '/finance/cogs-sales?scope=company&period=2026-02&channel=shop-1&entity=entity-1')
  expect(await screen.findByText('ORD-123')).toBeInTheDocument()
  expect(await screen.findAllByText('Shop One')).toHaveLength(2)
  expect(screen.getByRole('option', { name: 'Shopee' })).toHaveValue('SHOPEE')
  expect(screen.getByRole('option', { name: 'TikTok' })).toHaveValue('TIKTOK')
  expect(screen.getByRole('option', { name: 'Manual' })).toHaveValue('MANUAL')
  const refundTotal = screen.getByText('Refund', { selector: 'dt' })
  expect(refundTotal.nextElementSibling).toHaveTextContent('− Rp 100')
  expect(screen.getByText(/available FIFO layers/i)).toBeInTheDocument()
  expect(screen.getByText(/closed/i)).toBeInTheDocument()
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: /next/i }))
  await waitFor(() => expect(requests.at(-1)?.searchParams.get('page')).toBe('2'))
  await user.type(screen.getByLabelText('SKU'), 'ABC')
  await waitFor(() => expect(requests.at(-1)?.searchParams.get('sku')).toBe('ABC'))
  expect(requests.at(-1)?.searchParams.get('page')).not.toBe('2')
  expect(requests.at(-1)?.searchParams.get('entity')).toBe('entity-1')
})

it('shows endorsement details and sends the date and SKU filters', async () => {
  let requestUrl = ''
  server.use(
    http.get(`${apiBaseUrl}/finance/scopes/`, () => HttpResponse.json({ brands: [], entities: [] })),
    http.get(`${apiBaseUrl}/finance/cogs-endorse/`, ({ request }) => {
      requestUrl = request.url
      return HttpResponse.json({ count: 1, next: null, previous: null, scope: 'company', period: { start: '', end: '' }, statuses: [], results: [{ id: 'movement-1', date: '2026-02-01T12:00:00Z', sku: 'SKU-END', item: 'Sample item', quantity: 2, cogs: '450', notes: 'Gift', entity: 'entity-1', status: 'OPEN' }] })
    }),
  )
  renderPage('endorse', '/finance/cogs-endorse?scope=company&period=2026-02&date_from=2026-02-01&sku=SKU-END')
  expect(await screen.findByText('Sample item')).toBeInTheDocument()
  expect(screen.getByText('Gift')).toBeInTheDocument()
  expect(screen.getByText('SKU-END')).toBeInTheDocument()
  expect(Object.fromEntries(new URL(requestUrl).searchParams)).toMatchObject({ scope: 'company', period: '2026-02', date_from: '2026-02-01', sku: 'SKU-END' })
})

it('filters endorsements by entity and clears the filter and page on scope change', async () => {
  const requests: URL[] = []
  server.use(
    http.get(`${apiBaseUrl}/finance/cutoff/`, () => HttpResponse.json({ cutoff_day: 25, cutoff_time: '22:00:00' })),
    http.get(`${apiBaseUrl}/finance/scopes/`, () => HttpResponse.json({ brands: [{ id: 'b1', name: 'Brand One' }, { id: 'b2', name: 'Brand Two' }], entities: [{ id: 'e1', name: 'Entity One', brand_id: 'b1' }, { id: 'e2', name: 'Entity Two', brand_id: 'b2' }] })),
    http.get(`${apiBaseUrl}/finance/cogs-endorse/`, ({ request }) => {
      requests.push(new URL(request.url))
      return HttpResponse.json({ count: 1, next: null, previous: null, scope: 'company', period: { start: '', end: '' }, statuses: [], results: [{ id: 'movement-1', date: '2026-02-01T12:00:00Z', sku: 'SKU-END', item: 'Sample item', quantity: 2, cogs: '450', notes: 'Gift', entity: 'e1', status: 'OPEN' }] })
    }),
  )
  renderPage('endorse', '/finance/cogs-endorse?scope=company&period=2026-02&page=2')
  expect(await screen.findByText('Sample item')).toBeInTheDocument()
  expect(screen.getByText('Entity One', { selector: 'td' })).toBeInTheDocument()
  const user = userEvent.setup()
  await user.selectOptions(screen.getByLabelText('Entity'), 'e1')
  await waitFor(() => expect(requests.at(-1)?.searchParams.get('entity')).toBe('e1'))
  expect(requests.at(-1)?.searchParams.get('page')).not.toBe('2')
  await user.selectOptions(screen.getByLabelText('Scope'), 'brand:b2')
  await waitFor(() => expect(requests.at(-1)?.searchParams.get('scope')).toBe('brand:b2'))
  expect(requests.at(-1)?.searchParams.has('entity')).toBe(false)
  expect(within(screen.getByLabelText('Entity')).queryByRole('option', { name: 'Entity One' })).not.toBeInTheDocument()
  expect(screen.getByLabelText('Entity')).toHaveValue('')
})

const eventRows = [
  saleRow,
  { ...saleRow, id: 'item-1-cancellation', event: 'CANCELLATION', occurred_at: '2026-02-03T18:00:00Z', quantity: -2, cogs: '-400', gross: '-1000' },
  { ...saleRow, id: 'return-1', event: 'RETURN', occurred_at: '2026-02-05T03:30:00Z', quantity: -1, cogs: '-200', gross: '0' },
  // Same id as the sale on purpose: ids come from different tables.
  { ...saleRow, event: 'REFUND', occurred_at: '2026-02-06T04:00:00Z', refund: '750', sku: null, quantity: 0, cogs_per_unit: '0', cogs: '0', gross: '0' },
  { ...saleRow, id: 'release-1', event: 'PRE_GO_LIVE_RELEASE', occurred_at: '2026-02-07T05:00:00Z', confirmed: null, order_id: null, order_number: null, marketplace_order_number: null, sku: null, quantity: 0, cogs_per_unit: '0', cogs: '0' },
]

async function renderSales(results: object[], status: 'OPEN' | 'CLOSED' = 'OPEN') {
  server.use(
    http.get(`${apiBaseUrl}/finance/cutoff/`, () => HttpResponse.json({ cutoff_day: 25, cutoff_time: '22:00:00' })),
    http.get(`${apiBaseUrl}/finance/scopes/`, () => HttpResponse.json({ brands: [], entities: [{ id: 'entity-1', name: 'Entity One', brand_id: 'brand-1' }] })),
    http.get(`${apiBaseUrl}/marketplace-connections/`, () => HttpResponse.json({ next: null, results: [] })),
    http.get(`${apiBaseUrl}/finance/cogs-sales/`, () => HttpResponse.json({
      count: results.length, next: null, previous: null, scope: 'company', period: { start: '', end: '' },
      statuses: [{ entity: 'entity-1', status, closed_at: null }], results,
    })),
  )
  renderPage('sales', '/finance/cogs-sales?scope=company&period=2026-02')
  const table = await screen.findByRole('table', { name: 'COGS sales' })
  const headers = within(table).getAllByRole('columnheader').map(header => header.textContent)
  const rows = within(table).getAllByRole('row').slice(1)
  const cell = (row: number, header: string) => within(rows[row]).getAllByRole('cell')[headers.indexOf(header)]
  return { headers, rows, cell }
}

it('names each row event and when it happened beside the order number', async () => {
  const { headers, rows, cell } = await renderSales(eventRows)

  expect(headers).toEqual(['Entity', 'Confirmed date/time (WIB)', 'Order ID', 'Event', 'Event date/time (WIB)', 'Channel', 'SKU', 'Qty', 'COGS/unit', 'COGS × Qty', 'FIFO layers', 'Gross', 'Refund', 'Status'])
  expect(rows).toHaveLength(5)
  const expected = [
    ['Sale', '1 Feb 2026, 19:00'],
    ['Cancellation', '4 Feb 2026, 01:00'],
    ['Return', '5 Feb 2026, 10:30'],
    ['Refund', '6 Feb 2026, 11:00'],
    ['Pre-go-live release', '7 Feb 2026, 12:00'],
  ]
  expected.forEach(([label, when], row) => {
    expect(cell(row, 'Event')).toHaveTextContent(label)
    expect(cell(row, 'Event date/time (WIB)')).toHaveTextContent(when)
  })
  expect(cell(1, 'Confirmed date/time (WIB)')).toHaveTextContent('1 Feb 2026, 19:00')
})

it('leaves order and date cells blank when a row has none', async () => {
  const { cell } = await renderSales([...eventRows, { ...saleRow, id: 'return-2', event: 'RETURN', occurred_at: null }])

  expect(cell(4, 'Confirmed date/time (WIB)')).toBeEmptyDOMElement()
  expect(cell(4, 'Order ID')).toBeEmptyDOMElement()
  expect(cell(4, 'SKU')).toBeEmptyDOMElement()
  expect(cell(3, 'SKU')).toBeEmptyDOMElement()
  expect(cell(5, 'Event date/time (WIB)')).toBeEmptyDOMElement()
})

it('shows the refunded amount only on refund rows', async () => {
  const { cell } = await renderSales(eventRows)

  expect(cell(3, 'Refund')).toHaveTextContent('Rp 750')
  expect(cell(3, 'Refund')).not.toHaveTextContent('-')
  for (const row of [0, 1, 2, 4]) expect(cell(row, 'Refund')).toBeEmptyDOMElement()
})

it('puts a minus sign on the negative amounts of cancellations and returns', async () => {
  const { cell } = await renderSales(eventRows)

  expect(cell(1, 'Qty')).toHaveTextContent('-2')
  expect(cell(1, 'COGS × Qty')).toHaveTextContent('-Rp 400')
  expect(cell(1, 'Gross')).toHaveTextContent('-Rp 1.000')
  expect(cell(2, 'Qty')).toHaveTextContent('-1')
  expect(cell(2, 'COGS × Qty')).toHaveTextContent('-Rp 200')
})

it('still displays a month closed before events were recorded', async () => {
  const { rows, cell } = await renderSales([{ ...saleRow, status: 'CLOSED' }], 'CLOSED')

  expect(rows).toHaveLength(1)
  expect(cell(0, 'Event')).toHaveTextContent('Sale')
  expect(cell(0, 'Event date/time (WIB)')).toHaveTextContent('1 Feb 2026, 19:00')
  expect(cell(0, 'Refund')).toBeEmptyDOMElement()
  expect(cell(0, 'Status')).toHaveTextContent('Closed')
})

it('shows the typed number under the generated one on sale and event rows', async () => {
  const typed = { ...saleRow, marketplace_order_number: 'MP-2001' }
  const { cell } = await renderSales([typed, { ...typed, id: 'item-1-cancellation', event: 'CANCELLATION' }])

  for (const row of [0, 1]) {
    expect(cell(row, 'Order ID')).toHaveTextContent('ORD-123')
    expect(within(cell(row, 'Order ID')).getByText('MP-2001')).toBeInTheDocument()
  }
})
