import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { afterEach, it, expect, vi } from 'vitest'
import { apiBaseUrl, registerApiServer } from '../../../test/apiHookTestUtils'
import { server } from '../../../test/mswServer'
import { authSession } from '../../../test/queryHookFixtures'
import RecapPage from '../RecapPage'
import type { RecapListing } from '../../../types/finance'

const auth = vi.hoisted(() => ({ role: 'viewer' }))
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ ...authSession(false), user: { ...authSession(false).user, role: auth.role } }),
}))

registerApiServer()

afterEach(() => {
  auth.role = 'viewer'
  vi.restoreAllMocks()
})

function Location() {
  return <output aria-label="Location">{useLocation().search}</output>
}

const emptyListing: RecapListing = {
  scope: 'company',
  period: { start: '2026-01-25T22:00:00+07:00', end: '2026-02-25T22:00:00+07:00' },
  statuses: [],
  count: 0, next: null, previous: null, results: [],
  totals: { in: '0.00', out: '0.00' }, opening: null, closing: null,
}

const row = {
  id: 'recap-1', cash_account: 'bank-1', occurred_at: '2026-02-05T01:15:00Z',
  category: 'OPERATIONAL', report_line: 'OPERATIONAL_EXPENSE', subcategory: 'rent',
  subcategory_name: 'Rent', label: 'Office rent', direction: 'OUT', amount: '100.50',
  is_system: false, transfer_pair: null,
} as const

function renderPage(search: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[`/finance/recap${search}`]}>
        <RecapPage />
        <Location />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

it('shows a Fix link while held orders remain and removes it when they are cleared', async () => {
  auth.role = 'finance'
  registerReferences()
  let count = 1
  server.use(
    http.get(`${apiBaseUrl}/finance/held-orders/`, () => HttpResponse.json({ count, results: [] })),
    http.get(`${apiBaseUrl}/finance/recap/`, () => HttpResponse.json(emptyListing)),
  )
  const first = renderPage('?scope=company&period=2026-02')
  expect(await screen.findByRole('link', { name: 'Fix' })).toHaveAttribute('href', '/finance/shopee-uploads/fix')
  first.unmount()
  count = 0
  renderPage('?scope=company&period=2026-02')
  await screen.findByText('No Recap transactions match these filters.')
  expect(screen.queryByRole('link', { name: 'Fix' })).toBeNull()
})

function registerReferences(hasOpenings = true) {
  server.use(
    http.get(`${apiBaseUrl}/finance/held-orders/`, () => HttpResponse.json({ count: 0, results: [] })),
    http.get(`${apiBaseUrl}/finance/scopes/`, () => HttpResponse.json({
      brands: [{ id: 'b1', name: 'Example Brand' }],
      entities: [{ id: 'e1', name: 'Example Entity', brand_id: 'b1' }],
    })),
    http.get(`${apiBaseUrl}/finance/cutoff/`, () =>
      HttpResponse.json({ cutoff_day: 25, cutoff_time: '22:00:00' })),
    http.get(`${apiBaseUrl}/finance/cash-accounts/`, () => HttpResponse.json({
      next: null, results: [
        { id: 'bank-1', name: 'Bank', is_active: true, business_entity_id: 'e1' },
        { id: 'bank-2', name: 'Wallet', is_active: true, business_entity_id: 'e1' },
      ],
    })),
    http.get(`${apiBaseUrl}/finance/subcategories/`, () => HttpResponse.json({
      next: null, results: [{ id: 'rent', name: 'Rent', category: 'OPERATIONAL', is_active: true }],
    })),
    http.get(`${apiBaseUrl}/finance/openings/`, () => HttpResponse.json({ has_openings: hasOpenings })),
  )
}

it('changes the period in the URL while preserving the scope and performance month range', async () => {
  registerReferences()
  const requests: string[] = []
  server.use(
    http.get(`${apiBaseUrl}/finance/recap/`, ({ request }) => {
      const params = new URL(request.url).searchParams
      requests.push(`${params.get('scope')}:${params.get('period')}`)
      return HttpResponse.json(emptyListing)
    }),
  )
  renderPage('?scope=company&period=2026-02&from=2025-03&to=2026-02')

  expect(screen.getByLabelText('Period')).toHaveValue('2026-02')
  await waitFor(() => expect(requests).toContain('company:2026-02'))
  fireEvent.change(screen.getByLabelText('Period'), { target: { value: '2026-03' } })
  expect(screen.getByLabelText('Location')).toHaveTextContent('scope=company&period=2026-03&from=2025-03&to=2026-02')
  await waitFor(() => expect(requests).toContain('company:2026-03'))
})

it('loads filtered pages and preserves the account running balance when narrowing by date', async () => {
  registerReferences()
  let params = new URLSearchParams()
  server.use(http.get(`${apiBaseUrl}/finance/recap/`, ({ request }) => {
    params = new URL(request.url).searchParams
    const first = params.get('page') !== '2'
    const balance = !params.has('direction')
    return HttpResponse.json({
      ...emptyListing, scope: 'entity:e1', statuses: [{ entity: 'e1', status: 'OPEN', closed_at: null }],
      count: 21, next: first ? '/finance/recap/?page=2' : null, previous: first ? null : '/finance/recap/',
      results: [{ ...row, label: first ? 'Office rent' : 'Office supplies', balance: balance ? '899.50' : undefined }],
      totals: { in: '0.00', out: '200.50' }, opening: balance ? '1000.00' : null, closing: balance ? '799.50' : null,
    })
  }))
  renderPage('?scope=entity:e1&period=2026-02&account=bank-1')
  const user = userEvent.setup()
  expect(await screen.findByText('Office rent')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Edit Office rent' })).toBeNull()
  expect(screen.getByRole('columnheader', { name: 'Balance' })).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('From date'), { target: { value: '2026-02-01' } })
  expect(await screen.findByText('Balance b/f 2026-02-01')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Next' }))
  expect(await screen.findByText('Office supplies')).toBeInTheDocument()
  expect(params.get('date_from')).toBe('2026-02-01')
  expect(params.get('account')).toBe('bank-1')
  expect(params.get('page')).toBe('2')
  await user.selectOptions(screen.getByLabelText('Direction'), 'OUT')
  await waitFor(() => expect(params.get('direction')).toBe('OUT'))
  expect(await screen.findByText('Office rent')).toBeInTheDocument()
  expect(screen.queryByRole('columnheader', { name: 'Balance' })).toBeNull()
  expect(screen.getByText('Total out')).toBeInTheDocument()
  expect(params.get('page')).toBe('1')
})

it('shows the setup prompt when an entity has no opening balances', async () => {
  registerReferences(false)
  server.use(http.get(`${apiBaseUrl}/finance/recap/`, () => HttpResponse.json(emptyListing)))
  renderPage('?scope=entity:e1&period=2026-02')

  const prompt = await screen.findByRole('link', { name: 'Set up openings' })
  const { pathname, searchParams } = new URL(prompt.getAttribute('href') ?? '', 'https://frontend.example.test')
  expect(pathname).toBe('/finance/openings')
  expect(searchParams.get('entity')).toBe('e1')
  expect(searchParams.get('scope')).toBe('entity:e1')
  expect(searchParams.get('period')).toBe('2026-02')
  expect(screen.queryByRole('button', { name: 'Add transaction' })).toBeNull()
})

it('creates a subcategory inline and records a transaction in the selected entity', async () => {
  auth.role = 'finance'
  registerReferences()
  let subcategoryPayload: unknown
  let transactionPayload: unknown
  server.use(
    http.get(`${apiBaseUrl}/finance/recap/`, () => HttpResponse.json({
      ...emptyListing, scope: 'entity:e1', statuses: [{ entity: 'e1', status: 'OPEN', closed_at: null }],
      results: transactionPayload ? [row] : [],
    })),
    http.post(`${apiBaseUrl}/finance/subcategories/`, async ({ request }) => {
      subcategoryPayload = await request.json()
      return HttpResponse.json({ id: 'new-sub', name: 'Utility bills', category: 'OPERATIONAL', is_active: true }, { status: 201 })
    }),
    http.post(`${apiBaseUrl}/finance/recap/`, async ({ request }) => {
      transactionPayload = await request.json()
      return HttpResponse.json(row, { status: 201 })
    }),
  )

  renderPage('?scope=entity:e1&period=2026-02')
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'Add transaction' }))
  const dialog = within(screen.getByRole('dialog', { name: 'Add transaction' }))
  await user.selectOptions(dialog.getByLabelText('Cash account'), 'bank-1')
  fireEvent.change(dialog.getByLabelText('Date and time (WIB)'), { target: { value: '2026-01-25T22:00' } })
  await user.selectOptions(dialog.getByLabelText('Category'), 'OPERATIONAL')
  await user.click(dialog.getByRole('button', { name: 'New subcategory' }))
  await user.type(dialog.getByLabelText('Subcategory name'), 'Utility bills')
  await user.click(dialog.getByRole('button', { name: 'Create subcategory' }))
  await waitFor(() => expect(dialog.getByLabelText('Subcategory')).toHaveValue('new-sub'))
  await user.type(dialog.getByLabelText('Label'), 'Office rent')
  await user.type(dialog.getByLabelText('Amount'), '100.50')
  await user.click(dialog.getByRole('button', { name: 'Save' }))
  expect(await dialog.findByText('Choose a date and time inside the selected period.')).toBeInTheDocument()
  expect(transactionPayload).toBeUndefined()
  fireEvent.change(dialog.getByLabelText('Date and time (WIB)'), { target: { value: '2026-02-05T08:15' } })
  await user.click(dialog.getByRole('button', { name: 'Save' }))

  expect(await screen.findByText('Office rent')).toBeInTheDocument()
  expect(subcategoryPayload).toEqual({ category: 'OPERATIONAL', name: 'Utility bills' })
  expect(transactionPayload).toEqual({
    cash_account: 'bank-1', occurred_at: '2026-02-05T08:15+07:00', category: 'OPERATIONAL',
    subcategory: 'new-sub', label: 'Office rent', direction: 'OUT', amount: '100.50',
  })
})

it('lets only finance roles edit manual rows in an open entity period', async () => {
  auth.role = 'finance'
  registerReferences()
  let patchPayload: unknown
  server.use(
    http.get(`${apiBaseUrl}/finance/recap/`, ({ request }) => {
      const params = new URL(request.url).searchParams
      return HttpResponse.json({
        ...emptyListing, scope: params.get('scope'), statuses: [{
          entity: 'e1', status: params.get('period') === '2026-02' ? 'OPEN' : 'CLOSED', closed_at: null,
        }],
        results: [patchPayload ? { ...row, label: 'February rent' } : row, {
          ...row, id: 'recap-2', label: 'System receipt', is_system: true,
        }],
      })
    }),
    http.patch(`${apiBaseUrl}/finance/recap/recap-1/`, async ({ request }) => {
      patchPayload = await request.json()
      return HttpResponse.json({ ...row, label: 'February rent' })
    }),
  )
  renderPage('?scope=entity:e1&period=2026-02')
  const user = userEvent.setup()
  expect(await screen.findByText('System')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Edit System receipt' })).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Edit Office rent' }))
  const dialog = within(screen.getByRole('dialog', { name: 'Edit transaction' }))
  await user.clear(dialog.getByLabelText('Label'))
  await user.type(dialog.getByLabelText('Label'), 'February rent')
  fireEvent.change(dialog.getByLabelText('Date and time (WIB)'), { target: { value: '2026-02-25T22:01' } })
  await user.click(dialog.getByRole('button', { name: 'Save' }))
  expect(await dialog.findByText('Choose a date and time inside the selected period.')).toBeInTheDocument()
  expect(patchPayload).toBeUndefined()
  fireEvent.change(dialog.getByLabelText('Date and time (WIB)'), { target: { value: '2026-02-05T08:15' } })
  await user.click(dialog.getByRole('button', { name: 'Save' }))
  expect(await screen.findByText('February rent')).toBeInTheDocument()
  expect(patchPayload).toMatchObject({ label: 'February rent', occurred_at: row.occurred_at })

  await user.selectOptions(screen.getByLabelText('Scope'), 'brand:b1')
  expect(await screen.findByRole('columnheader', { name: 'Entity' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Edit February rent' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Add transaction' })).toBeNull()

  await user.selectOptions(screen.getByLabelText('Scope'), 'entity:e1')
  expect(await screen.findByRole('button', { name: 'Add transaction' })).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Period'), { target: { value: '2026-01' } })
  expect(await screen.findByText('Example Entity · Closed')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Edit February rent' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Add transaction' })).toBeNull()
})

it('uses the next cutoff month after the company cutoff and retries a failed register load', async () => {
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-25T15:00:01Z'))
  registerReferences()
  let calls = 0
  server.use(http.get(`${apiBaseUrl}/finance/recap/`, ({ request }) => {
    const params = new URL(request.url).searchParams
    expect(params.get('scope')).toBe('entity:e1')
    expect(params.get('period')).toBe('2027-01')
    calls += 1
    return calls === 1
      ? HttpResponse.json({ detail: 'Register unavailable' }, { status: 503 })
      : HttpResponse.json(emptyListing)
  }))

  renderPage('')
  expect(await screen.findByText('Register unavailable')).toBeInTheDocument()
  expect(screen.getByLabelText('Period')).toHaveValue('2027-01')
  await waitFor(() => {
    const params = new URLSearchParams(screen.getByLabelText('Location').textContent ?? '')
    expect(Object.fromEntries(params)).toEqual({
      scope: 'entity:e1', period: '2027-01', from: '2026-02', to: '2027-01',
    })
  })
  await userEvent.click(screen.getByRole('button', { name: 'Retry' }))
  expect(await screen.findByText('No Recap transactions match these filters.')).toBeInTheDocument()
})

it('keeps an explicit period usable when the cutoff lookup for the default range fails', async () => {
  registerReferences()
  server.use(
    http.get(`${apiBaseUrl}/finance/cutoff/`, () =>
      HttpResponse.json({ detail: 'Cutoff unavailable' }, { status: 503 })),
    http.get(`${apiBaseUrl}/finance/recap/`, () => HttpResponse.json(emptyListing)),
  )

  renderPage('?period=2026-02&from=2025-07&reference=123')
  expect(await screen.findByText('No Recap transactions match these filters.')).toBeInTheDocument()
  await waitFor(() => {
    const params = new URLSearchParams(screen.getByLabelText('Location').textContent ?? '')
    expect(Object.fromEntries(params)).toEqual({
      scope: 'entity:e1', period: '2026-02', from: '2025-07', reference: '123',
    })
  })
})

it('records a transfer and restricts corrections to the fields allowed for its linked rows', async () => {
  auth.role = 'admin'
  registerReferences()
  let created: unknown
  let corrected: unknown
  const transfer = { ...row, category: 'TRANSFER', label: 'Float transfer', subcategory: null, subcategory_name: null, transfer_pair: 'transfer-pair' }
  server.use(
    http.get(`${apiBaseUrl}/finance/cash-accounts/`, ({ request }) => {
      const page = new URL(request.url).searchParams.get('page')
      return HttpResponse.json(page === '1'
        ? { next: '/finance/cash-accounts/?page=2', results: [{ id: 'bank-1', name: 'Bank', is_active: true, business_entity_id: 'e1' }] }
        : { next: null, results: [{ id: 'bank-2', name: 'Wallet', is_active: true, business_entity_id: 'e1' }] })
    }),
    http.get(`${apiBaseUrl}/finance/recap/`, () => HttpResponse.json({
      ...emptyListing, scope: 'entity:e1', statuses: [{ entity: 'e1', status: 'OPEN', closed_at: null }],
      results: created ? [{ ...transfer, amount: corrected ? '50.25' : transfer.amount }] : [],
    })),
    http.post(`${apiBaseUrl}/finance/recap/`, async ({ request }) => {
      created = await request.json()
      return HttpResponse.json(transfer, { status: 201 })
    }),
    http.patch(`${apiBaseUrl}/finance/recap/recap-1/`, async ({ request }) => {
      corrected = await request.json()
      return HttpResponse.json({ ...transfer, amount: '50.25' })
    }),
  )

  renderPage('?scope=entity:e1&period=2026-02')
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'Add transaction' }))
  const add = within(screen.getByRole('dialog', { name: 'Add transaction' }))
  await user.selectOptions(add.getByLabelText('Cash account'), 'bank-1')
  await user.selectOptions(add.getByLabelText('Category'), 'TRANSFER')
  fireEvent.change(add.getByLabelText('Date and time (WIB)'), { target: { value: '2026-02-05T08:15' } })
  await user.type(add.getByLabelText('Label'), 'Float transfer')
  await user.type(add.getByLabelText('Amount'), '100.50')
  await user.click(add.getByRole('button', { name: 'Save' }))
  expect(await add.findByText('Select another account in this entity.')).toBeInTheDocument()
  expect(created).toBeUndefined()
  await user.selectOptions(add.getByLabelText('Destination account'), 'bank-2')
  await user.click(add.getByRole('button', { name: 'Save' }))
  await user.click(await screen.findByRole('button', { name: 'Edit Float transfer' }))
  expect(created).toEqual({
    cash_account: 'bank-1', to_account: 'bank-2', category: 'TRANSFER',
    occurred_at: '2026-02-05T08:15+07:00', label: 'Float transfer', amount: '100.50',
  })

  const edit = within(screen.getByRole('dialog', { name: 'Edit transaction' }))
  expect(edit.queryByLabelText('Cash account')).toBeNull()
  await user.clear(edit.getByLabelText('Amount'))
  await user.type(edit.getByLabelText('Amount'), '50.25')
  await user.click(edit.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(corrected).toEqual({ amount: '50.25', occurred_at: row.occurred_at, label: 'Float transfer' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
})
