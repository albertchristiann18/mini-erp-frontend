import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { apiBaseUrl, registerApiServer } from '../../../test/apiHookTestUtils'
import { server } from '../../../test/mswServer'
import { authSession } from '../../../test/queryHookFixtures'
import type { FinanceOpenings } from '../../../types/finance'
import OpeningsSetupPage from '../OpeningsSetupPage'
import RecapPage from '../RecapPage'

const auth = vi.hoisted(() => ({ role: 'admin' }))
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ ...authSession(false), user: { ...authSession(false).user, role: auth.role } }),
}))

registerApiServer()

afterEach(() => {
  auth.role = 'admin'
  vi.restoreAllMocks()
})

const emptyOpenings: FinanceOpenings = {
  entity: 'entity-1', has_openings: false, period: null, accounts: [],
  lines: {
    sales_receivable: null, upcoming_inventory: null, equipment: null, loans_given: null,
    other_receivable: null, other_payable: null, retained_earnings: null, loans: null, capital: null,
  },
}

const freshOpenings: FinanceOpenings = {
  entity: 'entity-1', has_openings: true, period: '2026-12',
  accounts: [{ account: 'bank-1', amount: '0.00' }],
  lines: {
    sales_receivable: '0.00', upcoming_inventory: '0.00', equipment: '0.00', loans_given: '0.00',
    other_receivable: '0.00', other_payable: '0.00', retained_earnings: '0.00', loans: [], capital: [],
  },
}

function registerFinance(initial = emptyOpenings) {
  let saved = initial
  server.use(
    http.get(`${apiBaseUrl}/finance/scopes/`, () => HttpResponse.json({
      brands: [], entities: [{ id: 'entity-1', name: 'Example Entity', brand_id: 'brand-1' }],
    })),
    http.get(`${apiBaseUrl}/finance/cash-accounts/`, ({ request }) => {
      expect(new URL(request.url).searchParams.get('entity')).toBe('entity-1')
      return HttpResponse.json({
        next: null, results: [
          { id: 'bank-1', name: 'Bank', business_entity_id: 'entity-1', is_active: true },
          { id: 'bank-2', name: 'Former wallet', business_entity_id: 'entity-1', is_active: false },
        ],
      })
    }),
    http.get(`${apiBaseUrl}/finance/cutoff/`, () =>
      HttpResponse.json({ cutoff_day: 25, cutoff_time: '22:00:00' })),
    http.get(`${apiBaseUrl}/finance/openings/`, ({ request }) => {
      expect(new URL(request.url).searchParams.get('entity')).toBe('entity-1')
      return HttpResponse.json(saved)
    }),
    http.get(`${apiBaseUrl}/finance/subcategories/`, () => HttpResponse.json({ next: null, results: [] })),
    http.get(`${apiBaseUrl}/finance/recap/`, () => HttpResponse.json({
      scope: 'entity:entity-1', period: { start: '2026-01-25', end: '2026-02-25' },
      statuses: [], totals: { in: '0.00', out: '0.00' }, opening: null, closing: null,
      count: 0, next: null, previous: null, results: [],
    })),
  )
  return (values: FinanceOpenings) => { saved = values }
}

function renderPage(path = '/finance/openings?entity=entity-1') {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/finance/openings" element={<OpeningsSetupPage />} />
          <Route path="/finance/recap" element={<RecapPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

it('requires confirmation before saving zero balances and returns to the same Recap context', async () => {
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-25T15:01:00Z'))
  const save = registerFinance()
  const writes: unknown[] = []
  server.use(http.post(`${apiBaseUrl}/finance/openings/`, async ({ request }) => {
    writes.push(await request.json())
    save(freshOpenings)
    return HttpResponse.json(freshOpenings, { status: 201 })
  }))
  renderPage('/finance/recap?scope=entity:entity-1&period=2026-02&from=2025-03&to=2026-02&account=bank-1')
  const user = userEvent.setup()
  await user.click(await screen.findByRole('link', { name: 'Set up openings' }))
  expect(await screen.findByLabelText('Opening period')).toHaveValue('2026-12')
  await user.click(screen.getByRole('button', { name: 'Fresh start' }))
  const dialog = within(screen.getByRole('dialog', { name: 'Confirm fresh start' }))
  await user.click(dialog.getByRole('button', { name: 'Cancel' }))
  expect(writes).toEqual([])
  await user.click(screen.getByRole('button', { name: 'Fresh start' }))
  await user.click(screen.getByRole('button', { name: 'Confirm fresh start' }))

  expect(await screen.findByText('Saved opening balances')).toBeInTheDocument()
  expect(writes).toEqual([{ entity: 'entity-1', period: '2026-12', fresh_start: true }])
  expect(screen.getByText('Bank')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Fresh start' })).toBeNull()
  const back = screen.getByRole('link', { name: 'Back to Recap' })
  expect(new URL(back.getAttribute('href') ?? '', 'https://frontend.example.test').searchParams.get('from')).toBe('2025-03')
  await user.click(back)
  expect(await screen.findByText('No Recap transactions match these filters.')).toBeInTheDocument()
  expect(screen.getByLabelText('Period')).toHaveValue('2026-02')
  expect(screen.getByLabelText('Account')).toHaveValue('bank-1')
  expect(screen.queryByRole('link', { name: 'Set up openings' })).toBeNull()
})

it('shows a workbook rejection and lets the admin retry with a selected cash account', async () => {
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-25T15:01:00Z'))
  const save = registerFinance()
  const uploaded: unknown[] = []
  const imported: FinanceOpenings = {
    ...freshOpenings,
    accounts: [{ account: 'bank-2', amount: '125.25' }],
    lines: {
      ...freshOpenings.lines,
      retained_earnings: '-35.00',
      loans: [{ who: 'Example lender', amount: '50.00' }],
      capital: [{ who: 'Example owner', amount: '75.00' }],
    },
  }
  server.use(http.post(`${apiBaseUrl}/finance/openings/upload/`, async ({ request }) => {
    expect(request.headers.get('content-type')).toMatch(/^multipart\/form-data; boundary=/)
    // Undici's multipart parser cannot return file parts under jsdom's File constructor.
    const body = await request.text()
    const field = (name: string) => body.match(new RegExp(`name="${name}"\\r\\n\\r\\n([^\\r\\n]*)`))?.[1] ?? null
    const cashAccount = field('cash_account')
    const file = body.match(/name="file"; filename="([^"]+)"/)?.[1]
    expect(body).toContain('\r\n\r\nsynthetic\r\n')
    uploaded.push({ entity: field('entity'), period: field('period'), cash_account: cashAccount, file })
    if (!cashAccount) return HttpResponse.json({ cash_account: 'Select a cash account for the entire Cash total.' }, { status: 400 })
    if (cashAccount === 'bank-1') {
      return HttpResponse.json({ accounts: ['Account does not belong to this entity'] }, { status: 400 })
    }
    save(imported)
    return HttpResponse.json(imported, { status: 201 })
  }))
  renderPage()
  const user = userEvent.setup({ applyAccept: false })
  const input = await screen.findByLabelText('Previous workbook')
  await user.upload(input, new File(['synthetic'], 'previous.csv'))
  await user.click(screen.getByRole('button', { name: 'Upload workbook' }))
  expect(await screen.findByText('Choose an .xlsx workbook.')).toBeInTheDocument()
  const largeFile = new File(['synthetic'], 'oversized.xlsx')
  Object.defineProperty(largeFile, 'size', { value: 26 * 1024 * 1024 })
  await user.upload(input, largeFile)
  await user.click(screen.getByRole('button', { name: 'Upload workbook' }))
  expect(await screen.findByText('Choose a workbook between 1 byte and 25 MB.')).toBeInTheDocument()
  expect(uploaded).toEqual([])
  const file = new File(['synthetic'], 'previous.xlsx')
  // The Node HTTP adapter needs a stream, which jsdom's File omits.
  Object.defineProperty(file, 'stream', {
    value: async function* () { yield new TextEncoder().encode('synthetic') },
  })
  await user.upload(input, file)
  await user.click(screen.getByRole('button', { name: 'Upload workbook' }))
  expect(await screen.findByText('Select a cash account for the entire Cash total.')).toBeInTheDocument()
  await user.selectOptions(screen.getByLabelText('Cash account for total'), 'bank-1')
  await user.click(screen.getByRole('button', { name: 'Upload workbook' }))
  expect(await screen.findByText('Account does not belong to this entity')).toBeInTheDocument()
  await user.selectOptions(screen.getByLabelText('Cash account for total'), 'bank-2')
  await user.click(screen.getByRole('button', { name: 'Upload workbook' }))

  expect(await screen.findByText('Saved opening balances')).toBeInTheDocument()
  expect(uploaded).toEqual([
    { entity: 'entity-1', period: '2026-12', cash_account: null, file: 'previous.xlsx' },
    { entity: 'entity-1', period: '2026-12', cash_account: 'bank-1', file: 'previous.xlsx' },
    { entity: 'entity-1', period: '2026-12', cash_account: 'bank-2', file: 'previous.xlsx' },
  ])
  expect(screen.getByText('Former wallet')).toBeInTheDocument()
  expect(screen.getByText('Example lender')).toBeInTheDocument()
  expect(screen.getByText('Example owner')).toBeInTheDocument()
  expect(screen.queryByLabelText('Previous workbook')).toBeNull()
})

it('lets finance users read saved openings and explains who can set up missing openings', async () => {
  auth.role = 'finance'
  const save = registerFinance(freshOpenings)
  const first = renderPage()
  expect(await screen.findByText('Saved opening balances')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Fresh start' })).toBeNull()
  first.unmount()

  save(emptyOpenings)
  renderPage()
  expect(await screen.findByText('An admin needs to set up opening balances for this entity.')).toBeInTheDocument()
  expect(screen.queryByLabelText('Previous workbook')).toBeNull()
})
