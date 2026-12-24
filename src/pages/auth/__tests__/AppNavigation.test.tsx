import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import App from '../../../App'
import { apiBaseUrl, registerApiServer } from '../../../test/apiHookTestUtils'
import { server } from '../../../test/mswServer'
import type { AuthUser } from '../../../types/auth'
import type { ColorAbbreviation } from '../../../types/purchasing'

const tokens = { access: 'test-access', refresh: 'test-refresh' }
const operator = {
  id: 1,
  username: 'operator',
  email: '',
  is_staff: true,
  company_id: 'test-company',
  company_name: 'Test Company',
  role: null,
} satisfies AuthUser

registerApiServer()

beforeEach(() => {
  const storage = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => { storage.set(key, value) },
    removeItem: (key: string) => { storage.delete(key) },
  })
  server.use(
    http.get(`${apiBaseUrl}/api/profile/`, ({ request }) =>
      request.headers.get('Authorization') === 'Bearer test-access'
        ? HttpResponse.json(operator)
        : new HttpResponse(null, { status: 403 }),
    ),
    http.get(`${apiBaseUrl}/finance/dashboard-kpis/`, () => HttpResponse.json({
      total_revenue: '250000',
      total_expenses: '100000',
      gross_profit: '150000',
      net_profit: '150000',
      outstanding_payables: '0',
      outstanding_receivables: '0',
      total_orders: 3,
      monthly_revenue: [],
    })),
  )
})

afterEach(() => {
  window.history.replaceState(null, '', '/')
})

it('requires both fields when a signed-out visitor opens a protected route', async () => {
  const user = userEvent.setup()
  window.history.replaceState(null, '', '/inventory/products')
  render(<App />)

  await user.click(await screen.findByRole('button', { name: 'Sign in' }))

  expect(await screen.findByText('Username is required')).toBeInTheDocument()
  expect(screen.getByText('Password is required')).toBeInTheDocument()
  expect(window.location.pathname).toBe('/login')
})

it('shows rejected credentials and opens the dashboard after a successful retry', async () => {
  const user = userEvent.setup()
  window.history.replaceState(null, '', '/login')
  server.use(
    http.post(`${apiBaseUrl}/api/token/`, async ({ request }) => {
      const credentials = await request.json() as { username: string; password: string }
      if (credentials.username === 'operator' && credentials.password === 'valid-password') {
        return HttpResponse.json(tokens)
      }
      return new HttpResponse(null, { status: 401 })
    }),
  )
  render(<App />)

  await user.type(screen.getByRole('textbox'), 'operator')
  await user.tab()
  await user.keyboard('wrong-password')
  await user.click(screen.getByRole('button', { name: 'Sign in' }))

  expect(await screen.findByText('Invalid username or password')).toBeInTheDocument()
  expect(window.location.pathname).toBe('/login')

  const password = screen.getByDisplayValue('wrong-password')
  await user.clear(password)
  await user.type(password, 'valid-password')
  await user.click(screen.getByRole('button', { name: 'Sign in' }))

  expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument()
  expect(window.location.pathname).toBe('/')
  expect(screen.getByText('operator')).toBeInTheDocument()
})

it('restores a session, follows sidebar navigation, and protects routes again after sign-out', async () => {
  const user = userEvent.setup()
  window.history.replaceState(null, '', '/login')
  localStorage.setItem('tokens', JSON.stringify(tokens))
  server.use(
    http.get(`${apiBaseUrl}/sourcing-pool/color-abbreviations/`, () =>
      HttpResponse.json([{ id: 'color-1', color_name: 'Forest Green', abbreviation: 'FG' } satisfies ColorAbbreviation]),
    ),
  )
  const app = render(<App />)

  const navigation = within(await screen.findByRole('navigation'))
  expect(screen.getByText('operator')).toBeInTheDocument()
  expect(window.location.pathname).toBe('/')
  const inventory = navigation.getByRole('button', { name: 'Inventory' })
  await user.click(inventory)
  expect(navigation.queryByRole('link', { name: 'Color Abbreviations' })).toBeNull()
  await user.click(inventory)
  await user.click(navigation.getByRole('link', { name: 'Color Abbreviations' }))

  expect(await screen.findByRole('cell', { name: 'Forest Green' })).toBeInTheDocument()
  expect(navigation.getByRole('link', { name: 'Color Abbreviations' })).toHaveAttribute('aria-current', 'page')

  await user.click(screen.getByRole('button', { name: 'Sign out' }))
  expect(await screen.findByRole('button', { name: 'Sign in' })).toBeInTheDocument()

  app.unmount()
  window.history.replaceState(null, '', '/inventory/color-abbreviations')
  render(<App />)
  expect(await screen.findByRole('button', { name: 'Sign in' })).toBeInTheDocument()
  expect(screen.queryByRole('navigation')).toBeNull()
})

it('prompts for openings at once, without repeating a refused report request', async () => {
  window.history.replaceState(null, '', '/finance/reports/pnl-performance?scope=entity:entity-1&from=2025-03&to=2026-02')
  localStorage.setItem('tokens', JSON.stringify(tokens))
  let requests = 0
  server.use(
    http.get(`${apiBaseUrl}/finance/scopes/`, () => HttpResponse.json({ brands: [], entities: [] })),
    http.get(`${apiBaseUrl}/finance/cutoff/`, () => HttpResponse.json({ cutoff_day: 25, cutoff_time: '22:00:00' })),
    http.get(`${apiBaseUrl}/finance/reports/pnl-performance/`, () => {
      requests += 1
      return HttpResponse.json({ code: 'openings_required' }, { status: 409 })
    }),
  )
  render(<App />)

  expect(await screen.findByRole('link', { name: 'Set up openings' })).toBeInTheDocument()
  expect(requests).toBe(1)
})
