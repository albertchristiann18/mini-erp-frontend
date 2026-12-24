import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { it, expect, vi } from 'vitest'
import { apiBaseUrl, registerApiServer } from '../../../test/apiHookTestUtils'
import { server } from '../../../test/mswServer'
import { authSession } from '../../../test/queryHookFixtures'
import PnlPerformancePage from '../PnlPerformancePage'

vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => authSession(false) }))
registerApiServer()

const month = { month: '2026-02', gross: null, net: '1200', cogs: '300', exp_interest: '0', pl: '900', pl_pct: '0.75', growth: '0.125', retroloaded: true }
const ratio = { month: '2026-02', cogs_sales: '0.25', cogs_endorse: '0', marketing: '0.1', salary: '0', operational: '0', interest: '0', other_expense: '0' }

function setup(url: string, requests: string[], cutoffFails = false) {
  server.use(
    http.get(`${apiBaseUrl}/finance/scopes/`, () => HttpResponse.json({ brands: [{ id: 'brand-1', name: 'North Brand' }], entities: [{ id: 'entity-1', name: 'North Entity', brand_id: 'brand-1' }] })),
    http.get(`${apiBaseUrl}/finance/cutoff/`, () => cutoffFails ? HttpResponse.json({ detail: 'Cutoff unavailable' }, { status: 500 }) : HttpResponse.json({ cutoff_day: 25, cutoff_time: '22:00:00' })),
    http.get(`${apiBaseUrl}/finance/reports/pnl-performance/`, ({ request }) => {
      const query = new URL(request.url).searchParams
      requests.push(query.toString())
      if (query.get('scope') === 'entity:deleted') return HttpResponse.json({ detail: 'Scope not found' }, { status: 404 })
      if (query.get('scope')?.endsWith(':unopened')) return HttpResponse.json({ code: 'openings_required' }, { status: 409 })
      if (query.get('scope') === 'entity:broken') return HttpResponse.json({ detail: 'Report unavailable' }, { status: 500 })
      return HttpResponse.json({ scope: query.get('scope'), from: query.get('from'), to: query.get('to'), months: [{ ...month, entities: [{ ...month, entity: 'entity-1' }] }], ratios: [{ ...ratio, entities: [{ ...ratio, entity: 'entity-1' }] }] })
    }),
  )
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[url]}><PnlPerformancePage /></MemoryRouter></QueryClientProvider>)
}

it('shows historical totals and percentages and reveals company entities by brand', async () => {
  const requests: string[] = []
  setup('/?scope=company&period=2026-01&from=2025-03&to=2026-02', requests)
  const table = await screen.findByRole('table', { name: 'P&L Performance' })
  const row = within(table).getByRole('button', { name: '2026-02' }).closest('tr') as HTMLElement
  expect(row).toHaveTextContent('—')
  expect(row).toHaveTextContent('1.200')
  expect(row).toHaveTextContent('75%')
  expect(row).toHaveTextContent('12.5%')
  expect(within(screen.getByRole('table', { name: 'Ratios' })).getByText('25%')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument()
  expect(within(table).queryByText('North Brand')).not.toBeInTheDocument()
  const user = userEvent.setup()
  await user.click(within(table).getByRole('button', { name: '2026-02' }))
  expect(within(table).queryByText('North Entity')).not.toBeInTheDocument()
  await user.click(within(table).getByRole('button', { name: 'North Brand' }))
  expect(within(table).getByText('North Entity')).toBeInTheDocument()
  expect(Object.fromEntries(new URLSearchParams(requests[0]))).toEqual({ scope: 'company', from: '2025-03', to: '2026-02' })
  const tab = new URL(screen.getByRole('link', { name: 'Income Statement' }).getAttribute('href') ?? '', 'https://example.test')
  expect(Object.fromEntries(tab.searchParams)).toEqual({ scope: 'company', period: '2026-01', from: '2025-03', to: '2026-02' })
})

it('allows recovery from a deleted selected scope', async () => {
  const requests: string[] = []
  setup('/?scope=entity:deleted&period=2026-01&from=2025-03&to=2026-02', requests)
  expect(await screen.findByText('Scope not found')).toBeInTheDocument()
  expect(screen.getByLabelText('Scope')).toHaveValue('entity:deleted')
  expect(screen.getByRole('option', { name: 'Selected scope' })).toHaveValue('entity:deleted')
  await userEvent.setup().selectOptions(screen.getByLabelText('Scope'), 'company')
  expect(await screen.findByRole('table', { name: 'P&L Performance' })).toBeInTheDocument()
  expect(new URLSearchParams(requests.at(-1)).get('scope')).toBe('company')
})

it('loads an explicit range without a period when the cutoff request fails', async () => {
  const requests: string[] = []
  setup('/?scope=company&from=2025-03&to=2026-02', requests, true)
  expect(await screen.findByRole('table', { name: 'P&L Performance' })).toBeInTheDocument()
  expect(Object.fromEntries(new URLSearchParams(requests[0]))).toEqual({ scope: 'company', from: '2025-03', to: '2026-02' })
  expect(screen.queryByText('Cutoff unavailable')).not.toBeInTheDocument()
})

it('defaults empty range parameters', async () => {
  const requests: string[] = []
  setup('/?scope=company&period=2020-01&from=&to=', requests)
  await screen.findByRole('table', { name: 'P&L Performance' })
  expect(new URLSearchParams(requests[0]).get('from')).toMatch(/^\d{4}-\d{2}$/)
  expect(new URLSearchParams(requests[0]).get('to')).toMatch(/^\d{4}-\d{2}$/)
})

it('defaults the range independently of period and supports changing scope and correcting an invalid range', async () => {
  const requests: string[] = []
  setup('/?scope=company&period=2020-01', requests)
  await screen.findByRole('table', { name: 'P&L Performance' })
  const initial = new URLSearchParams(requests[0])
  expect(initial.get('to')).not.toBe('2020-01')
  const from = initial.get('from') ?? ''
  const to = initial.get('to') ?? ''
  expect((Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + Number(to.slice(5)) - Number(from.slice(5))).toBe(11)
  const user = userEvent.setup()
  await user.selectOptions(screen.getByLabelText('Scope'), 'brand:brand-1')
  await waitFor(() => expect(new URLSearchParams(requests.at(-1)).get('scope')).toBe('brand:brand-1'))
  fireEvent.change(screen.getByLabelText('From'), { target: { value: '' } })
  expect(screen.getByRole('alert')).toHaveTextContent('Choose a range')
  const count = requests.length
  fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-02' } })
  expect(requests).toHaveLength(count)
  fireEvent.change(screen.getByLabelText('From'), { target: { value: '2016-01' } })
  expect(screen.getByRole('alert')).toHaveTextContent('Choose a range')
  expect(requests).toHaveLength(count)
  fireEvent.change(screen.getByLabelText('From'), { target: { value: '2025-03' } })
  await waitFor(() => expect(requests.length).toBeGreaterThan(count))
  await waitFor(() => expect(Object.fromEntries(new URLSearchParams(requests.at(-1)))).toEqual({ scope: 'brand:brand-1', from: '2025-03', to: '2026-02' }))
  const tab = new URL(screen.getByRole('link', { name: 'Income Statement' }).getAttribute('href') ?? '', 'https://example.test')
  expect(tab.searchParams.get('period')).toBe('2020-01')
})

it('prompts to set up openings for an entity without opening balances', async () => {
  setup('/?scope=entity:unopened&from=2025-03&to=2026-02', [])
  const link = await screen.findByRole('link', { name: 'Set up openings' })
  const target = new URL(link.getAttribute('href') ?? '', 'https://example.test')
  expect(target.pathname).toBe('/finance/openings')
  expect(target.searchParams.get('entity')).toBe('unopened')
  expect(screen.queryByText(/unexpected error/i)).not.toBeInTheDocument()
})

it('asks for a business entity when a wider scope is missing openings', async () => {
  setup('/?scope=brand:unopened&from=2025-03&to=2026-02', [])
  expect(await screen.findByText('Select a business entity to set up openings.')).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'Set up openings' })).not.toBeInTheDocument()
})

it('keeps the error with Retry for other failures', async () => {
  setup('/?scope=entity:broken&from=2025-03&to=2026-02', [])
  expect(await screen.findByText('Report unavailable')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument()
})
