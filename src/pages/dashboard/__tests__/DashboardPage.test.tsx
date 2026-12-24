import { fireEvent, render, screen } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import DashboardPage from '../DashboardPage'
import { AuthContext } from '../../../contexts/AuthContext'
import { apiBaseUrl, createQueryWrapper, registerApiServer } from '../../../test/apiHookTestUtils'
import { server } from '../../../test/mswServer'
import { authSession } from '../../../test/queryHookFixtures'

registerApiServer()

// 00:05 on 1 July in Jakarta, still 30 June in UTC.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-06-30T17:05:00Z'))
})
afterEach(() => vi.useRealTimers())

const kpis = {
  total_revenue: '250000.50', total_expenses: '100000', gross_profit: '150000', net_profit: '150000',
  outstanding_payables: '0', outstanding_receivables: '0', total_orders: 3,
  monthly_revenue: [{ month: '2026-07', revenue: '250000.50', expenses: '100000' }],
}

function serve(respond: (params: URLSearchParams) => Response) {
  const requests: Record<string, string>[] = []
  server.use(http.get(`${apiBaseUrl}/finance/dashboard-kpis/`, ({ request }) => {
    const params = new URL(request.url).searchParams
    requests.push(Object.fromEntries(params))
    return respond(params)
  }))
  return requests
}

function Url() {
  return <output aria-label="URL">{useLocation().search}</output>
}

function renderPage(url = '/') {
  const Wrapper = createQueryWrapper()
  render(
    <AuthContext.Provider value={authSession(true)}><Wrapper>
      <MemoryRouter initialEntries={[url]}><DashboardPage /><Url /></MemoryRouter>
    </Wrapper></AuthContext.Provider>,
  )
}

it('asks for the current company-local month through today and formats the decimal strings', async () => {
  const requests = serve(() => HttpResponse.json(kpis))
  renderPage()

  expect(await screen.findByText(/250\.001/)).toBeInTheDocument()
  expect(screen.getByText('3')).toBeInTheDocument()
  expect(requests).toEqual([{ start_date: '2026-07-01', end_date: '2026-07-01' }])
})

it('does not request with an empty date', async () => {
  const requests = serve(() => HttpResponse.json(kpis))
  renderPage()
  await screen.findByText('Total Orders')

  fireEvent.change(screen.getByLabelText('From'), { target: { value: '' } })

  expect(await screen.findByText('No data available.')).toBeInTheDocument()
  expect(requests).toHaveLength(1)
})

it.each([
  ['2026-07-02', 'Must be on or after start_date.'],
  ['2015-01-01', 'The range cannot exceed 120 months.'],
])('shows the server message for a rejected range starting %s', async (start, message) => {
  serve(params => params.get('start_date') === start
    ? HttpResponse.json({ end_date: [message] }, { status: 400 })
    : HttpResponse.json(kpis))
  renderPage()
  await screen.findByText('Total Orders')

  fireEvent.change(screen.getByLabelText('From'), { target: { value: start } })

  expect(await screen.findByRole('alert')).toHaveTextContent(message)
})

it('takes the date range from the URL and writes changes back to it', async () => {
  const requests = serve(() => HttpResponse.json(kpis))
  renderPage('/?from=2026-01-05&to=2026-02-10')
  await screen.findByText('Total Orders')

  expect(screen.getByLabelText('From')).toHaveValue('2026-01-05')
  expect(requests).toEqual([{ start_date: '2026-01-05', end_date: '2026-02-10' }])

  fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-03-01' } })

  expect(screen.getByLabelText('URL')).toHaveTextContent('?from=2026-01-05&to=2026-03-01')
  await screen.findByText('Total Orders')
  expect(requests[1]).toEqual({ start_date: '2026-01-05', end_date: '2026-03-01' })
})
