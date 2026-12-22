import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { it, expect, vi } from 'vitest'
import { apiBaseUrl, registerApiServer } from '../../../test/apiHookTestUtils'
import { server } from '../../../test/mswServer'
import { authSession } from '../../../test/queryHookFixtures'
import FinancialPositionPage from '../FinancialPositionPage'

vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => authSession(false),
}))

registerApiServer()

it('shows the financial position for the selected entity and period', async () => {
  let params: Record<string, string> = {}
  server.use(
    http.get(`${apiBaseUrl}/finance/scopes/`, () => HttpResponse.json({ brands: [], entities: [] })),
    http.get(`${apiBaseUrl}/finance/cutoff/`, () => HttpResponse.json({ cutoff_day: 25, cutoff_time: '22:00:00' })),
    http.get(`${apiBaseUrl}/finance/reports/financial-position/`, ({ request }) => {
      params = Object.fromEntries(new URL(request.url).searchParams)
      return HttpResponse.json({
        scope: 'entity:entity-1', period: { start: '2026-01-25T22:00:00+07:00', end: '2026-02-25T22:00:00+07:00' }, statuses: [],
        assets: [{ key: 'cash', label: 'Cash', amount: '1234567', rows: [{ id: 'account-1', label: 'Bank account', amount: '1234567' }] }],
        liabilities_equity: [{ key: 'capital', label: 'Capital', amount: '1000' }],
        re_statement: { opening: '100', net_profit: '200', adjustment_inventory: '-50', closing: '250' },
        ledger_blocks: [{ block: 'Cash', in: [{ timestamp: '2026-02-01T10:00:00Z', label: 'Deposit', amount: '300' }], out: [{ timestamp: '2026-02-02T10:00:00Z', label: 'Withdrawal', amount: '-50' }] }],
      })
    }),
  )
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={queryClient}><MemoryRouter initialEntries={['/finance/reports/financial-position?scope=entity:entity-1&period=2026-02&from=2025-03&to=2026-02']}><FinancialPositionPage /></MemoryRouter></QueryClientProvider>)

  expect(await screen.findByText('Bank account')).toBeInTheDocument()
  expect(screen.getAllByText(/1\.234\.567/).length).toBeGreaterThan(0)
  expect(screen.getByText('Capital')).toBeInTheDocument()
  expect(screen.getByText('Adjustment Inventory')).toBeInTheDocument()
  expect(screen.getByText('Deposit')).toBeInTheDocument()
  expect(screen.getByText('Deposit').closest('tr')).toHaveTextContent('01 Feb 2026')
  expect(screen.getByText('Withdrawal').closest('tr')).toHaveTextContent('-Rp')
  expect(params).toEqual({ scope: 'entity:entity-1', period: '2026-02' })
})

it('shows company totals and expandable brand and entity details', async () => {
  const periods: string[] = []
  server.use(
    http.get(`${apiBaseUrl}/finance/scopes/`, () => HttpResponse.json({ brands: [{ id: 'brand-1', name: 'Brand One' }], entities: [{ id: 'entity-1', name: 'Entity One', brand_id: 'brand-1' }] })),
    http.get(`${apiBaseUrl}/finance/reports/financial-position/`, ({ request }) => {
      periods.push(new URL(request.url).searchParams.get('period') ?? '')
      return HttpResponse.json({
      scope: 'company', period: { start: '', end: '' }, statuses: [],
      assets: [{ key: 'cash', label: 'Cash', amount: '1200', brands: [{ brand: 'brand-1', amount: '1200', entities: [{ entity: 'entity-1', amount: '1200' }] }], entities: [{ entity: 'entity-1', amount: '1200' }] }],
      liabilities_equity: [{ key: 'capital', label: 'Capital', amount: '500', brands: [{ brand: 'brand-1', amount: '500', entities: [{ entity: 'entity-1', amount: '500' }] }], entities: [{ entity: 'entity-1', amount: '500' }] }], re_statement: { opening: '100', net_profit: '0', adjustment_inventory: '0', closing: '100', brands: [{ brand: 'brand-1', opening: '100', net_profit: '0', adjustment_inventory: '0', closing: '100', entities: [{ entity: 'entity-1', opening: '100', net_profit: '0', adjustment_inventory: '0', closing: '100' }] }], entities: [{ entity: 'entity-1', opening: '100', net_profit: '0', adjustment_inventory: '0', closing: '100' }] },
      ledger_blocks: [{ block: 'Cash', in: [{ timestamp: null, label: 'Deposit', amount: '300', entity: 'entity-1' }], out: [{ timestamp: null, label: 'Withdrawal', amount: '-50', entity: 'entity-1' }] }],
      })
    }),
  )
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={queryClient}><MemoryRouter initialEntries={['/?scope=company&period=2026-02&from=2025-03&to=2026-02']}><FinancialPositionPage /></MemoryRouter></QueryClientProvider>)
  expect(await screen.findByText('Deposit')).toBeInTheDocument()
  expect(screen.getByText('Deposit').closest('tr')).toHaveTextContent('Entity One')
  expect(screen.getByText('Withdrawal').closest('tr')).toHaveTextContent('Entity One')
  expect(screen.getByText('Capital').closest('tr')).toHaveTextContent('500')
  expect(screen.getByText('Opening').closest('tr')).toHaveTextContent('100')
  expect(periods).toEqual(['2026-02'])
  expect(screen.queryByRole('button', { name: 'Brand One' })).not.toBeInTheDocument()
  await userEvent.setup().click(screen.getByRole('button', { name: /Cash/ }))
  expect(screen.getByRole('button', { name: 'Brand One' })).toBeInTheDocument()
  await userEvent.setup().click(screen.getByRole('button', { name: /Brand One/ }))
  expect(screen.getAllByText('Entity One').length).toBeGreaterThan(0)
})

it('shows reports for company, brand and entity selections', async () => {
  let requests = 0
  server.use(
    http.get(`${apiBaseUrl}/finance/scopes/`, () => HttpResponse.json({ brands: [{ id: 'brand-1', name: 'Brand' }], entities: [{ id: 'entity-1', name: 'Entity One', brand_id: 'brand-1' }] })),
    http.get(`${apiBaseUrl}/finance/reports/financial-position/`, () => {
      requests += 1
      return HttpResponse.json({ scope: 'entity:entity-1', period: { start: '', end: '' }, statuses: [], assets: [{ key: 'inventory', label: 'Inventory', amount: null }, { key: 'equipment', label: 'Equipment', amount: '0' }], liabilities_equity: [], re_statement: { opening: '0', net_profit: '0', adjustment_inventory: '0', closing: '0' }, ledger_blocks: [] })
    }),
  )
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={queryClient}><MemoryRouter initialEntries={['/?scope=company&period=2026-02&from=2025-03&to=2026-02']}><FinancialPositionPage /></MemoryRouter></QueryClientProvider>)
  const user = userEvent.setup()
  expect((await screen.findByText('Inventory')).closest('tr')).toHaveTextContent('Unavailable')
  await screen.findByRole('option', { name: 'Brand' })
  await user.selectOptions(screen.getByLabelText('Scope'), 'brand:brand-1')
  await waitFor(() => expect(requests).toBe(2))
  expect(screen.getByRole('link', { name: 'Income Statement' })).toHaveAttribute('href', expect.stringContaining('scope=brand%3Abrand-1'))
  await user.selectOptions(screen.getByLabelText('Scope'), 'entity:entity-1')
  expect((await screen.findByText('Inventory')).closest('tr')).toHaveTextContent('Unavailable')
  expect(screen.getByText('Equipment').closest('tr')).toHaveTextContent('0')
  await waitFor(() => expect(requests).toBe(3))
})

it('shows a loading state and retries a failed request', async () => {
  let requests = 0
  server.use(
    http.get(`${apiBaseUrl}/finance/scopes/`, () => HttpResponse.json({ brands: [], entities: [] })),
    http.get(`${apiBaseUrl}/finance/reports/financial-position/`, () => {
      requests += 1
      if (requests === 1) return HttpResponse.json({ detail: 'Report unavailable' }, { status: 500 })
      return HttpResponse.json({ scope: 'entity:entity-1', period: { start: '', end: '' }, statuses: [], assets: [], liabilities_equity: [], re_statement: { opening: '0', net_profit: '0', adjustment_inventory: '0', closing: '0' }, ledger_blocks: [] })
    }),
  )
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={queryClient}><MemoryRouter initialEntries={['/?scope=entity:entity-1&period=2026-02&from=2025-03&to=2026-02']}><FinancialPositionPage /></MemoryRouter></QueryClientProvider>)
  expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument()
  expect(await screen.findByRole('alert')).toHaveTextContent('Report unavailable')
  await userEvent.setup().click(screen.getByRole('button', { name: 'Retry' }))
  expect(await screen.findByText('No balance sheet data.')).toBeInTheDocument()
})
