import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { it, expect, vi } from 'vitest'
import { apiBaseUrl, registerApiServer } from '../../../test/apiHookTestUtils'
import { server } from '../../../test/mswServer'
import { authSession } from '../../../test/queryHookFixtures'
import PnlReportsPage from '../PnlReportsPage'

vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => authSession(false),
}))

registerApiServer()

it('groups company period statuses by brand and shows closed dates', async () => {
  server.use(
    http.get(`${apiBaseUrl}/finance/scopes/`, () => HttpResponse.json({ brands: [{ id: 'brand-1', name: 'North Brand' }], entities: [
      { id: 'entity-1', name: 'First Entity', brand_id: 'brand-1' },
      { id: 'entity-2', name: 'Second Entity', brand_id: 'brand-1' },
      { id: 'entity-3', name: 'Third Entity', brand_id: 'brand-1' },
    ] })),
    http.get(`${apiBaseUrl}/finance/cutoff/`, () => HttpResponse.json({ cutoff_day: 25, cutoff_time: '22:00:00' })),
    http.get(`${apiBaseUrl}/finance/reports/income-statement/`, () => HttpResponse.json({
      scope: 'company', period: { start: '', end: '' }, lines: [], statuses: [
        { entity: 'entity-1', status: 'OPEN', closed_at: null },
        { entity: 'entity-2', status: 'CLOSED', closed_at: '2026-02-26T00:00:00Z' },
        { entity: 'entity-3', status: 'STALE', closed_at: null },
      ],
    })),
  )
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><MemoryRouter initialEntries={['/?scope=company&period=2026-02']}><PnlReportsPage section="income-statement" /></MemoryRouter></QueryClientProvider>)
  const brand = await within(screen.getByLabelText('Period status')).findByRole('group', { name: 'North Brand' })
  expect(brand).toHaveTextContent('First Entity · Open')
  expect(brand).toHaveTextContent('Second Entity · Closed')
  expect(brand).toHaveTextContent('Third Entity · Stale')
  expect(within(brand).getByText('2026-02-26')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Reopen' })).not.toBeInTheDocument()
})

it('reveals company sales and expense details by brand and entity', async () => {
  const channel = { channel: 'SHOPEE', entity: 'entity-1', gross: '1200', refunds: '0', seller_vouchers: '0', marketplace_fee: { total: '0', items: [] }, pph22: '0', return_cost: '0', net: '1200' }
  const expense = { entity: 'entity-1', total: '500', subcategories: [{ id: 'sub-1', name: 'Supplies', total: '500', rows: [] }] }
  server.use(
    http.get(`${apiBaseUrl}/finance/scopes/`, () => HttpResponse.json({ brands: [{ id: 'brand-1', name: 'North Brand' }], entities: [{ id: 'entity-1', name: 'North Entity', brand_id: 'brand-1' }] })),
    http.get(`${apiBaseUrl}/finance/cutoff/`, () => HttpResponse.json({ cutoff_day: 25, cutoff_time: '22:00:00' })),
    http.get(`${apiBaseUrl}/marketplace-connections/`, () => HttpResponse.json({ next: null, results: [] })),
    http.get(`${apiBaseUrl}/finance/reports/income-statement/`, () => HttpResponse.json({
      scope: 'company', period: { start: '', end: '' }, statuses: [], lines: [
        { key: 'gross', label: 'Gross Revenue', amount: '1234', entities: [{ entity: 'entity-1', amount: '1234' }], brands: [{ brand: 'brand-1', amount: '1234', entities: [{ entity: 'entity-1', amount: '1234' }] }] },
        { key: 'net', label: 'Net Revenue', amount: '987', entities: [{ entity: 'entity-1', amount: '987' }], brands: [{ brand: 'brand-1', amount: '987', entities: [{ entity: 'entity-1', amount: '987' }] }] },
      ],
    })),
    http.get(`${apiBaseUrl}/finance/reports/sales-expenses/`, () => HttpResponse.json({
      scope: 'company', period: { start: '', end: '' }, statuses: [], channels: [channel],
      channels_by_entity: [{ entity: 'entity-1', channels: [channel] }],
      channels_by_brand: [{ brand: 'brand-1', entities: [{ entity: 'entity-1', channels: [channel] }] }],
      expenses: [{ category: 'Other', total: '500', subcategories: expense.subcategories, entities: [expense], brands: [{ brand: 'brand-1', total: '500', entities: [expense] }] }],
    })),
  )
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><MemoryRouter initialEntries={['/?scope=company&period=2026-02']}><PnlReportsPage section="sales-expenses" /></MemoryRouter></QueryClientProvider>)
  const user = userEvent.setup()
  const sales = await screen.findByRole('region', { name: 'Sales' })
  expect(await within(sales).findByText(/Gross Revenue.*1\.234/, { selector: 'p' })).toBeInTheDocument()
  expect(within(sales).getByText(/Net Revenue.*987/, { selector: 'p' })).toBeInTheDocument()
  expect(within(sales).queryByText('Shopee')).not.toBeInTheDocument()
  const brand = within(sales).getByRole('button', { name: /North Brand/ })
  expect(brand).toHaveTextContent('1.234')
  expect(brand).toHaveTextContent('987')
  await user.click(brand)
  const entity = within(sales).getByRole('button', { name: /North Entity/ })
  expect(entity).toHaveTextContent('1.234')
  expect(entity).toHaveTextContent('987')
  await user.click(entity)
  expect(within(sales).getByText('Shopee')).toBeInTheDocument()
  const expenses = screen.getByRole('region', { name: 'Expenses' })
  expect(within(expenses).queryByText('Supplies')).not.toBeInTheDocument()
  await user.click(within(expenses).getByRole('button', { name: /Other/ }))
  await user.click(within(expenses).getByRole('button', { name: /North Brand/ }))
  await user.click(within(expenses).getByRole('button', { name: /North Entity/ }))
  expect(within(expenses).getByText(/Supplies/)).toBeInTheDocument()
})

it('reveals company income statement amounts by brand and entity', async () => {
  server.use(
    http.get(`${apiBaseUrl}/finance/scopes/`, () => HttpResponse.json({
      brands: [{ id: 'brand-1', name: 'North Brand' }],
      entities: [{ id: 'entity-1', name: 'North Entity', brand_id: 'brand-1' }],
    })),
    http.get(`${apiBaseUrl}/finance/cutoff/`, () => HttpResponse.json({ cutoff_day: 25, cutoff_time: '22:00:00' })),
    http.get(`${apiBaseUrl}/finance/reports/income-statement/`, () => HttpResponse.json({
      scope: 'company', period: { start: '', end: '' }, statuses: [],
      lines: [{ key: 'gross', label: 'Gross Revenue', amount: '1200', entities: [{ entity: 'entity-1', amount: '1200' }], brands: [{ brand: 'brand-1', amount: '1200', entities: [{ entity: 'entity-1', amount: '1200' }] }] }],
    })),
  )
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><MemoryRouter initialEntries={['/?scope=company&period=2026-02']}><PnlReportsPage section="income-statement" /></MemoryRouter></QueryClientProvider>)
  const gross = await screen.findByText('Gross Revenue')
  expect(gross.closest('tr')).toHaveTextContent('1.200')
  const table = within(gross.closest('table') as HTMLElement)
  expect(table.queryByText('North Brand')).not.toBeInTheDocument()
  expect(table.queryByText('North Entity')).not.toBeInTheDocument()
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: /Gross Revenue/ }))
  expect(table.getByText('North Brand').closest('tr')).toHaveTextContent('1.200')
  expect(table.queryByText('North Entity')).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: /North Brand/ }))
  expect(table.getByText('North Entity').closest('tr')).toHaveTextContent('1.200')
})

it('shows a read-only income statement and preserves report filters in the sales tab', async () => {
  server.use(
    http.get(`${apiBaseUrl}/finance/scopes/`, () => HttpResponse.json({ brands: [], entities: [] })),
    http.get(`${apiBaseUrl}/finance/cutoff/`, () => HttpResponse.json({ cutoff_day: 25, cutoff_time: '22:00:00' })),
    http.get(`${apiBaseUrl}/finance/reports/income-statement/`, () => HttpResponse.json({
      scope: 'company',
      period: { start: '2026-01-25T22:00:00+07:00', end: '2026-02-25T22:00:00+07:00' },
      statuses: [],
      lines: [{ key: 'gross', label: 'Gross Revenue', amount: '1234567', entities: [] }],
    })),
  )
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/finance/reports/income-statement?scope=company&period=2026-02&from=2025-03&to=2026-02']}>
        <PnlReportsPage section="income-statement" />
      </MemoryRouter>
    </QueryClientProvider>,
  )

  const gross = await screen.findByText('Gross Revenue')
  expect(gross.closest('tr')).toHaveTextContent('1.234.567')
  expect(within(gross.closest('tr') as HTMLElement).queryByRole('link')).toBeNull()
  const tab = screen.getByRole('link', { name: 'Sales & Expenses' })
  const target = new URL(tab.getAttribute('href') ?? '', 'https://frontend.example.test')
  expect(target.pathname).toBe('/finance/reports/sales-expenses')
  expect(Object.fromEntries(target.searchParams)).toEqual({ scope: 'company', period: '2026-02', from: '2025-03', to: '2026-02' })
})

it('expands fee and expense details and links to the filtered proof pages', async () => {
  server.use(
    http.get(`${apiBaseUrl}/finance/scopes/`, () => HttpResponse.json({ brands: [], entities: [] })),
    http.get(`${apiBaseUrl}/finance/reports/sales-expenses/`, () => HttpResponse.json({
      scope: 'company', period: { start: '2026-01-25T22:00:00+07:00', end: '2026-02-25T22:00:00+07:00' }, statuses: [],
      channels: [{ channel: 'shop', entity: 'entity-1', gross: '1000', refunds: '10', seller_vouchers: '20', marketplace_fee: { total: '30', items: [{ name: 'Legacy fee', amount: '30' }] }, pph22: '5', return_cost: '6', net: '929' },
        { channel: 'shop-2', entity: 'entity-1', gross: '2000', refunds: '0', seller_vouchers: '0', marketplace_fee: { total: '40', items: [{ name: 'Service fee', amount: '15' }, { name: 'Commission', amount: '25' }] }, pph22: '0', return_cost: '0', net: '1960' }],
      expenses: ['Other', 'Marketing', 'Loan Interest'].map((category, index) => ({ category, total: '500', subcategories: [{ id: `sub-${index}`, name: `Supplies ${index}`, total: '500', rows: [{ id: `row-${index}`, entity: 'entity-1', date: '2026-02-01T18:00:00Z', label: `Paper ${index}`, amount: '500' }] }] })),
    })),
    http.get(`${apiBaseUrl}/marketplace-connections/`, () => HttpResponse.json({ next: null, results: [] })),
  )
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={queryClient}><MemoryRouter initialEntries={['/finance/reports/sales-expenses?scope=company&period=2026-02&from=2025-03&to=2026-02']}><PnlReportsPage section="sales-expenses" /></MemoryRouter></QueryClientProvider>)
  const user = userEvent.setup()
  const gross = await screen.findAllByRole('link', { name: 'Gross Revenue' })
  expect(gross[0]).toHaveAttribute('href', expect.stringContaining('/finance/cogs-sales?scope=company&period=2026-02'))
  expect(gross[0]).toHaveAttribute('href', expect.stringContaining('channel=shop'))
  const fees = screen.getAllByText(/Marketplace Fee/)
  await user.click(fees[0])
  await user.click(fees[1])
  expect(screen.getByText(/Legacy fee/)).toHaveTextContent('30')
  expect(screen.getByText(/Service fee/)).toHaveTextContent('15')
  expect(screen.getByText(/Commission/)).toHaveTextContent('25')
  for (const [index, category] of ['OTHERS', 'MARKETING', 'LOAN_INTEREST'].entries()) {
    await user.click(screen.getByText(new RegExp(`Supplies ${index}`)))
    const row = screen.getByRole('link', { name: new RegExp(`Paper ${index}`) })
    const target = new URL(row.getAttribute('href') ?? '', 'https://frontend.example.test')
    expect(target.pathname).toBe('/finance/recap')
    expect(target.searchParams.get('scope')).toBe('company')
    expect(target.searchParams.get('period')).toBe('2026-02')
    expect(target.searchParams.get('category')).toBe(category)
    expect(target.searchParams.get('subcategory')).toBe(`sub-${index}`)
    expect(target.searchParams.get('date_from')).toBe('2026-02-02')
    expect(target.searchParams.get('date_to')).toBe('2026-02-02')
  }
})

it('shows zero income statement lines when there is no activity', async () => {
  server.use(
    http.get(`${apiBaseUrl}/finance/scopes/`, () => HttpResponse.json({ brands: [], entities: [] })),
    http.get(`${apiBaseUrl}/finance/reports/income-statement/`, () => HttpResponse.json({ scope: 'company', period: { start: '', end: '' }, statuses: [], lines: [{ key: 'gross', label: 'Gross Revenue', amount: '0', entities: [] }, { key: 'net_profit', label: 'Net Profit', amount: '0', entities: [] }] })),
  )
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={queryClient}><MemoryRouter initialEntries={['/?scope=company&period=2026-02&from=2025-03&to=2026-02']}><PnlReportsPage section="income-statement" /></MemoryRouter></QueryClientProvider>)
  expect((await screen.findByText('Gross Revenue')).closest('tr')).toHaveTextContent('0')
  expect(screen.getByText('Net Profit').closest('tr')).toHaveTextContent('0')
})

it('shows an empty sales report when the seeded expense categories have no rows', async () => {
  server.use(
    http.get(`${apiBaseUrl}/finance/scopes/`, () => HttpResponse.json({ brands: [], entities: [] })),
    http.get(`${apiBaseUrl}/finance/reports/sales-expenses/`, () => HttpResponse.json({ scope: 'company', period: { start: '', end: '' }, statuses: [], channels: [], expenses: ['Operational', 'Marketing', 'Salary', 'Other', 'Loan Interest'].map(category => ({ category, total: '0', subcategories: [] })) })),
  )
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={queryClient}><MemoryRouter initialEntries={['/?scope=company&period=2026-02&from=2025-03&to=2026-02']}><PnlReportsPage section="sales-expenses" /></MemoryRouter></QueryClientProvider>)
  expect(await screen.findByText('No sales or expenses for this period.')).toBeInTheDocument()
})

it('keeps report filters when navigating between both tabs', async () => {
  server.use(
    http.get(`${apiBaseUrl}/finance/scopes/`, () => HttpResponse.json({ brands: [], entities: [] })),
    http.get(`${apiBaseUrl}/finance/reports/income-statement/`, () => HttpResponse.json({ scope: 'company', period: { start: '', end: '' }, statuses: [], lines: [{ key: 'gross', label: 'Gross Revenue', amount: '0', entities: [] }] })),
    http.get(`${apiBaseUrl}/finance/reports/sales-expenses/`, () => HttpResponse.json({ scope: 'company', period: { start: '', end: '' }, statuses: [], channels: [], expenses: [] })),
  )
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={queryClient}><MemoryRouter initialEntries={['/finance/reports/income-statement?scope=company&period=2026-02&from=2025-03&to=2026-02']}><Routes><Route path="/finance/reports/income-statement" element={<PnlReportsPage section="income-statement" />} /><Route path="/finance/reports/sales-expenses" element={<PnlReportsPage section="sales-expenses" />} /></Routes></MemoryRouter></QueryClientProvider>)
  const user = userEvent.setup()
  await user.click(screen.getByRole('link', { name: 'Sales & Expenses' }))
  expect(await screen.findByText('No sales or expenses for this period.')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Income Statement' })).toHaveAttribute('href', '/finance/reports/income-statement?scope=company&period=2026-02&from=2025-03&to=2026-02')
  await user.click(screen.getByRole('link', { name: 'Income Statement' }))
  expect(await screen.findByText('Gross Revenue')).toBeInTheDocument()
})

it('shows loading and an actionable error when the report fails', async () => {
  server.use(
    http.get(`${apiBaseUrl}/finance/scopes/`, () => HttpResponse.json({ brands: [], entities: [] })),
    http.get(`${apiBaseUrl}/finance/reports/income-statement/`, () => HttpResponse.json({ detail: 'Report unavailable' }, { status: 500 })),
  )
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={queryClient}><MemoryRouter initialEntries={['/?scope=company&period=2026-02&from=2025-03&to=2026-02']}><PnlReportsPage section="income-statement" /></MemoryRouter></QueryClientProvider>)
  expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument()
  expect(await screen.findByRole('alert')).toHaveTextContent('Report unavailable')
  expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
})

it('keeps sales cards usable when channel names cannot be loaded', async () => {
  server.use(
    http.get(`${apiBaseUrl}/finance/scopes/`, () => HttpResponse.json({ brands: [], entities: [] })),
    http.get(`${apiBaseUrl}/marketplace-connections/`, () => HttpResponse.json({ detail: 'Channels unavailable' }, { status: 500 })),
    http.get(`${apiBaseUrl}/finance/reports/sales-expenses/`, () => HttpResponse.json({
      scope: 'company', period: { start: '', end: '' }, statuses: [], expenses: [],
      channels: [{ channel: 'SHOPEE', entity: 'entity-1', gross: '1000', refunds: '0', seller_vouchers: '0', marketplace_fee: { total: '0', items: [] }, pph22: '0', return_cost: '0', net: '1000' }],
    })),
  )
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={queryClient}><MemoryRouter initialEntries={['/?scope=company&period=2026-02&from=2025-03&to=2026-02']}><PnlReportsPage section="sales-expenses" /></MemoryRouter></QueryClientProvider>)
  expect(await screen.findByRole('alert')).toHaveTextContent('Channels unavailable')
  expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
  expect(screen.getByText('Shopee')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Gross Revenue' })).toBeInTheDocument()
})

it('carries each card owner with the same channel into its gross revenue link', async () => {
  server.use(
    http.get(`${apiBaseUrl}/finance/scopes/`, () => HttpResponse.json({ brands: [], entities: [] })),
    http.get(`${apiBaseUrl}/marketplace-connections/`, () => HttpResponse.json({ next: null, results: [] })),
    http.get(`${apiBaseUrl}/finance/reports/sales-expenses/`, () => HttpResponse.json({
      scope: 'company', period: { start: '', end: '' }, statuses: [], expenses: [],
      channels: ['entity-1', 'entity-2'].map(entity => ({ channel: 'SHOPEE', entity, gross: '1000', refunds: '0', seller_vouchers: '0', marketplace_fee: { total: '0', items: [] }, pph22: '0', return_cost: '0', net: '1000' })),
    })),
  )
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><MemoryRouter initialEntries={['/?scope=company&period=2026-02&from=2025-03&to=2026-02']}><PnlReportsPage section="sales-expenses" /></MemoryRouter></QueryClientProvider>)
  const links = await screen.findAllByRole('link', { name: 'Gross Revenue' })
  for (const [index, link] of links.entries()) {
    const target = new URL(link.getAttribute('href') ?? '', 'https://frontend.example.test')
    expect(target.pathname).toBe('/finance/cogs-sales')
    expect(Object.fromEntries(target.searchParams)).toMatchObject({ scope: 'company', period: '2026-02', from: '2025-03', to: '2026-02', channel: 'SHOPEE', entity: `entity-${index + 1}` })
  }
})
