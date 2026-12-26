import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { afterEach, it, expect, vi } from 'vitest'
import { apiBaseUrl, registerApiServer } from '../../../test/apiHookTestUtils'
import { server } from '../../../test/mswServer'
import { authSession } from '../../../test/queryHookFixtures'
import { financePeriodCloseKeys } from '../../../lib/financeKeys'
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

function renderPage(search: string, queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })) {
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
    http.get(`${apiBaseUrl}/marketplace-connections/`, () => HttpResponse.json({ next: null, results: [] })),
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

it('shows and filters recap transactions by entity in company scope', async () => {
  registerReferences()
  const requests: URL[] = []
  server.use(http.get(`${apiBaseUrl}/finance/recap/`, ({ request }) => {
    requests.push(new URL(request.url))
    return HttpResponse.json({ ...emptyListing, count: 1, results: [{ ...row, entity: 'e1' }] })
  }))
  renderPage('?scope=company&period=2026-02&page=2')
  expect(await screen.findByText('Office rent')).toBeInTheDocument()
  expect(screen.getByRole('columnheader', { name: 'Entity' })).toBeInTheDocument()
  expect(screen.getByText('Example Entity', { selector: 'td' })).toBeInTheDocument()
  await userEvent.selectOptions(screen.getByLabelText('Entity'), 'e1')
  await waitFor(() => expect(Object.fromEntries(requests.at(-1)!.searchParams)).toMatchObject({ scope: 'company', entity: 'e1' }))
  expect(requests.at(-1)?.searchParams.get('page')).not.toBe('2')
  await userEvent.selectOptions(screen.getByLabelText('Scope'), 'brand:b1')
  await waitFor(() => expect(requests.at(-1)?.searchParams.get('scope')).toBe('brand:b1'))
  expect(requests.at(-1)?.searchParams.has('entity')).toBe(false)
  expect(screen.getByLabelText('Entity')).toHaveValue('')
})

it('clears an incompatible account and limits accounts when selecting an entity', async () => {
  registerReferences()
  const requests: URL[] = []
  server.use(
    http.get(`${apiBaseUrl}/finance/scopes/`, () => HttpResponse.json({
      brands: [{ id: 'b1', name: 'Example Brand' }],
      entities: [{ id: 'e1', name: 'First Entity', brand_id: 'b1' }, { id: 'e2', name: 'Second Entity', brand_id: 'b1' }],
    })),
    http.get(`${apiBaseUrl}/finance/cash-accounts/`, () => HttpResponse.json({ next: null, results: [
      { id: 'bank-1', name: 'First Bank', is_active: true, business_entity_id: 'e1' },
      { id: 'bank-2', name: 'Second Bank', is_active: true, business_entity_id: 'e2' },
    ] })),
    http.get(`${apiBaseUrl}/finance/recap/`, ({ request }) => {
      requests.push(new URL(request.url))
      return HttpResponse.json(emptyListing)
    }),
  )
  renderPage('?scope=company&period=2026-02&account=bank-1')
  await screen.findByText('No Recap transactions match these filters.')
  await userEvent.selectOptions(screen.getByLabelText('Entity'), 'e2')
  await waitFor(() => expect(requests.at(-1)?.searchParams.get('entity')).toBe('e2'))
  expect(requests.at(-1)?.searchParams.has('account')).toBe(false)
  expect(screen.getByLabelText('Account')).toHaveValue('')
  expect(within(screen.getByLabelText('Account')).queryByRole('option', { name: 'First Bank' })).not.toBeInTheDocument()
  expect(within(screen.getByLabelText('Account')).getByRole('option', { name: 'Second Bank' })).toBeInTheDocument()
})

it('ignores an entity outside the selected brand', async () => {
  registerReferences()
  const requests: URL[] = []
  server.use(http.get(`${apiBaseUrl}/finance/recap/`, ({ request }) => {
    requests.push(new URL(request.url))
    return HttpResponse.json(emptyListing)
  }))
  renderPage('?scope=brand:b1&period=2026-02&entity=other')
  await screen.findByText('No Recap transactions match these filters.')
  expect(requests.at(-1)?.searchParams.get('scope')).toBe('brand:b1')
  expect(requests.at(-1)?.searchParams.has('entity')).toBe(false)
})

it('ignores an unknown entity in a company link', async () => {
  registerReferences()
  const requests: URL[] = []
  server.use(http.get(`${apiBaseUrl}/finance/recap/`, ({ request }) => {
    requests.push(new URL(request.url))
    return HttpResponse.json(emptyListing)
  }))
  renderPage('?scope=company&period=2026-02&entity=unknown')
  await screen.findByText('No Recap transactions match these filters.')
  expect(requests.length).toBeGreaterThan(0)
  expect(requests.every(request => !request.searchParams.has('entity'))).toBe(true)
  expect(screen.getByLabelText('Entity')).toHaveValue('')
})

it('ignores an incompatible account in a loaded entity filter link', async () => {
  registerReferences()
  const requests: URL[] = []
  server.use(
    http.get(`${apiBaseUrl}/finance/scopes/`, () => HttpResponse.json({ brands: [], entities: [{ id: 'e1', name: 'First Entity', brand_id: 'b1' }, { id: 'e2', name: 'Second Entity', brand_id: 'b1' }] })),
    http.get(`${apiBaseUrl}/finance/recap/`, ({ request }) => {
      requests.push(new URL(request.url))
      return HttpResponse.json(emptyListing)
    }),
  )
  renderPage('?scope=company&period=2026-02&entity=e2&account=bank-1')
  await screen.findByText('No Recap transactions match these filters.')
  expect(requests.length).toBeGreaterThan(0)
  expect(requests.every(request => !request.searchParams.has('account'))).toBe(true)
  expect(requests.at(-1)?.searchParams.get('entity')).toBe('e2')
  expect(screen.getByLabelText('Account')).toHaveValue('')
  await userEvent.selectOptions(screen.getByLabelText('Entity'), '')
  await waitFor(() => expect(requests.at(-1)?.searchParams.has('entity')).toBe(false))
  expect(requests.at(-1)?.searchParams.has('account')).toBe(false)
  expect(screen.getByLabelText('Account')).toHaveValue('')
})

it('keeps a compatible account in a loaded entity filter link', async () => {
  registerReferences()
  const requests: URL[] = []
  server.use(http.get(`${apiBaseUrl}/finance/recap/`, ({ request }) => {
    requests.push(new URL(request.url))
    return HttpResponse.json(emptyListing)
  }))
  renderPage('?scope=company&period=2026-02&entity=e1&account=bank-1')
  await screen.findByText('No Recap transactions match these filters.')
  expect(requests.at(-1)?.searchParams.get('account')).toBe('bank-1')
  expect(screen.getByLabelText('Account')).toHaveValue('bank-1')
})

it('opens the close dialog for an entity and shows its statement balance prefill', async () => {
  auth.role = 'finance'
  registerReferences()
  let checkParams = new URLSearchParams()
  server.use(
    http.get(`${apiBaseUrl}/finance/recap/`, () => HttpResponse.json({
      ...emptyListing, scope: 'entity:e1', statuses: [{ entity: 'e1', status: 'OPEN', closed_at: null }],
    })),
    http.get(`${apiBaseUrl}/finance/periods/close-check/`, ({ request }) => {
      checkParams = new URL(request.url).searchParams
      return HttpResponse.json({
        blockers: [], warnings: [], empty: false,
        accounts: [{ id: 'bank-1', closing: '100.00', prefill: '99.00', prefill_source: 'saldo_saya' }],
      })
    }),
  )
  renderPage('?scope=entity:e1&period=2026-02')
  await userEvent.click(await screen.findByRole('button', { name: 'Close' }))
  const dialog = await screen.findByRole('dialog', { name: /close/i })
  expect(await within(dialog).findByDisplayValue('99.00')).toBeInTheDocument()
  expect(within(dialog).getByText(/check against app/i)).toBeInTheDocument()
  expect(checkParams.get('scope')).toBe('entity:e1')
  expect(checkParams.get('period')).toBe('2026-02')
})

it('prevents closing when a checked account is missing from account details', async () => {
  auth.role = 'finance'
  registerReferences()
  server.use(
    http.get(`${apiBaseUrl}/finance/recap/`, () => HttpResponse.json({
      ...emptyListing, scope: 'entity:e1', statuses: [{ entity: 'e1', status: 'OPEN', closed_at: null }],
    })),
    http.get(`${apiBaseUrl}/finance/periods/close-check/`, () => HttpResponse.json({
      blockers: [], warnings: [], empty: false,
      accounts: [{ id: 'missing', closing: '0.00', prefill: '0.00', prefill_source: 'previous_close' }],
    })),
  )
  renderPage('?scope=entity:e1&period=2026-02')
  await userEvent.click(await screen.findByRole('button', { name: 'Close' }))
  const dialog = within(await screen.findByRole('dialog', { name: /close/i }))
  const accountError = await dialog.findByText(/cash account details are incomplete/i)
  expect(accountError).toBeInTheDocument()
  expect(within(accountError.parentElement as HTMLElement).getByRole('button', { name: 'Retry' })).toBeInTheDocument()
  expect(dialog.getByRole('button', { name: 'Close period' })).toBeDisabled()
})

it('requires balances and a second confirmation before closing an empty period with a warning', async () => {
  auth.role = 'finance'
  registerReferences()
  let payload: unknown
  server.use(
    http.get(`${apiBaseUrl}/finance/recap/`, () => HttpResponse.json({
      ...emptyListing, scope: 'entity:e1', statuses: [{ entity: 'e1', status: 'OPEN', closed_at: null }],
    })),
    http.get(`${apiBaseUrl}/finance/periods/close-check/`, () => HttpResponse.json({
      blockers: [], warnings: [{ code: 'data_through', channel: 'shop-1', latest: null }], empty: true,
      accounts: [
        { id: 'bank-1', closing: '0.00', prefill: null, prefill_source: null },
        { id: 'bank-2', closing: '10.00', prefill: null, prefill_source: null },
      ],
    })),
    http.post(`${apiBaseUrl}/finance/periods/close/`, async ({ request }) => {
      payload = await request.json()
      return HttpResponse.json({ scope: 'entity:e1', period: emptyListing.period, statuses: [{ entity: 'e1', status: 'CLOSED', closed_at: null }], warnings: [] })
    }),
  )
  renderPage('?scope=entity:e1&period=2026-02')
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'Close' }))
  const dialog = within(await screen.findByRole('dialog', { name: /close/i }))
  expect(await dialog.findByText(/data through/i)).toBeInTheDocument()
  await user.type(dialog.getByLabelText(/statement balance.*bank/i), '0')
  expect(dialog.getByRole('button', { name: 'Close period' })).toBeDisabled()
  expect(payload).toBeUndefined()
  expect(dialog.getByLabelText(/statement balance.*wallet/i)).toHaveAttribute('aria-required', 'true')
  await user.type(dialog.getByLabelText(/statement balance.*wallet/i), '10.00')
  expect(dialog.getByRole('button', { name: 'Close period' })).toBeEnabled()
  await user.click(dialog.getByRole('button', { name: 'Close period' }))
  expect(payload).toBeUndefined()
  expect(await dialog.findByText(/empty period/i)).toBeInTheDocument()
  await user.click(dialog.getByRole('button', { name: 'Confirm close' }))
  await waitFor(() => expect(payload).toEqual({
    entity: 'e1', period: '2026-02',
    statement_balances: [{ account: 'bank-1', amount: '0' }, { account: 'bank-2', amount: '10.00' }],
    confirm_empty: true,
  }))
})

it('uploads Saldo Saya for an eligible shop and refreshes its prefill without losing another balance', async () => {
  auth.role = 'finance'
  registerReferences()
  let uploaded: { channel: string | undefined; file: string | undefined } | undefined
  let uploadCount = 0
  let refreshFailed = false
  let failDuringUpload = false
  let releaseUpload: () => void = () => {}
  const uploadGate = new Promise<void>(resolve => { releaseUpload = resolve })
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  server.use(
    http.get(`${apiBaseUrl}/finance/recap/`, () => HttpResponse.json({
      ...emptyListing, scope: 'entity:e1', statuses: [{ entity: 'e1', status: 'OPEN', closed_at: null }],
    })),
    http.get(`${apiBaseUrl}/marketplace-connections/`, () => HttpResponse.json({ next: null, results: [
      { id: 'shop-1', display_name: 'Eligible shop', platform: 'SHOPEE', is_active: true, business_entity_id: 'e1', cash_account_id: 'bank-2' },
      { id: 'shop-2', display_name: 'Other entity shop', platform: 'SHOPEE', is_active: true, business_entity_id: 'e2', cash_account_id: 'bank-2' },
      { id: 'shop-3', display_name: 'Inactive shop', platform: 'SHOPEE', is_active: false, business_entity_id: 'e1', cash_account_id: 'bank-2' },
    ] })),
    http.get(`${apiBaseUrl}/finance/periods/close-check/`, () => {
      if (failDuringUpload) return HttpResponse.json({ detail: 'Refresh failed during upload' }, { status: 500 })
      if (uploaded && !refreshFailed) {
        refreshFailed = true
        return HttpResponse.json({ detail: 'Refresh failed' }, { status: 500 })
      }
      return HttpResponse.json({
        blockers: [], warnings: [], empty: false,
        accounts: [
          { id: 'bank-1', closing: '0.00', prefill: null, prefill_source: null },
          { id: 'bank-2', closing: '0.00', prefill: uploaded ? '45.00' : null, prefill_source: uploaded ? 'saldo_saya' : null },
        ],
      })
    }),
    http.post(`${apiBaseUrl}/finance/uploads/shopee/saldo/`, async ({ request }) => {
      uploadCount += 1
      expect(request.headers.get('content-type')).toMatch(/^multipart\/form-data; boundary=/)
      // Undici's multipart parser cannot return file parts under jsdom's File constructor.
      const body = await request.text()
      uploaded = {
        channel: body.match(/name="channel"\r\n\r\n([^\r\n]*)/)?.[1],
        file: body.match(/name="file"; filename="([^"]+)"/)?.[1],
      }
      expect(body).toContain('\r\n\r\nsaldo\r\n')
      await uploadGate
      return HttpResponse.json({})
    }),
  )
  renderPage('?scope=entity:e1&period=2026-02', queryClient)
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'Close' }))
  const dialog = within(await screen.findByRole('dialog', { name: /close/i }))
  await user.type(await dialog.findByLabelText(/statement balance.*bank/i), '12.34')
  expect(await dialog.findByRole('option', { name: 'Eligible shop' })).toBeInTheDocument()
  expect(dialog.queryByRole('option', { name: 'Other entity shop' })).toBeNull()
  expect(dialog.queryByRole('option', { name: 'Inactive shop' })).toBeNull()
  await user.selectOptions(dialog.getByLabelText('Channel'), 'shop-1')
  const file = new File(['saldo'], 'saldo.xlsx')
  // The Node HTTP adapter needs a stream, which jsdom's File omits.
  Object.defineProperty(file, 'stream', {
    value: async function* () { yield new TextEncoder().encode('saldo') },
  })
  await user.upload(dialog.getByLabelText('Saldo Saya file'), file)
  await user.click(dialog.getByRole('button', { name: 'Upload Saldo Saya' }))
  await waitFor(() => expect(uploaded?.channel).toBe('shop-1'))
  expect(uploaded?.file).toBe('saldo.xlsx')
  failDuringUpload = true
  await act(async () => { await queryClient.invalidateQueries({ queryKey: financePeriodCloseKeys.all() }) })
  const activeError = await dialog.findByText('Refresh failed during upload')
  expect(within(activeError.parentElement as HTMLElement).getByRole('button', { name: 'Retry' })).toBeDisabled()
  expect(dialog.getByLabelText(/statement balance.*wallet/i)).toHaveAttribute('readonly')
  failDuringUpload = false
  releaseUpload()
  const refreshError = await dialog.findByText('Refresh failed')
  await waitFor(() => expect(within(refreshError.parentElement as HTMLElement).getByRole('button', { name: 'Retry' })).toBeEnabled())
  expect(dialog.getByRole('button', { name: 'Close period' })).toBeDisabled()
  expect(dialog.getByLabelText(/statement balance.*wallet/i)).toHaveAttribute('readonly')
  await act(async () => { await queryClient.invalidateQueries({ queryKey: financePeriodCloseKeys.all() }) })
  const pending = await dialog.findByText('Refresh the uploaded balance to continue.')
  expect(dialog.getByRole('button', { name: 'Close period' })).toBeDisabled()
  expect(dialog.getByLabelText(/statement balance.*wallet/i)).toHaveAttribute('readonly')
  await user.click(within(pending.parentElement as HTMLElement).getByRole('button', { name: 'Retry' }))
  await waitFor(() => expect(dialog.getByLabelText(/statement balance.*wallet/i)).toHaveValue('45.00'))
  expect(dialog.getByLabelText(/statement balance.*bank/i)).toHaveValue('12.34')
  expect(dialog.getByRole('button', { name: 'Close period' })).toBeEnabled()
  expect(uploadCount).toBe(1)
})

it('lets only an admin confirm reopening a closed entity period and refreshes its status', async () => {
  registerReferences()
  let payload: unknown
  let status = 'CLOSED'
  server.use(
    http.get(`${apiBaseUrl}/finance/recap/`, () => HttpResponse.json({
      ...emptyListing, scope: 'entity:e1', statuses: [{ entity: 'e1', status, closed_at: null }],
    })),
    http.get(`${apiBaseUrl}/finance/periods/history/`, () => HttpResponse.json({ history: [], later_closed_periods: [] })),
    http.post(`${apiBaseUrl}/finance/periods/reopen/`, async ({ request }) => {
      payload = await request.json()
      status = 'OPEN'
      return new HttpResponse(null, { status: 200 })
    }),
  )
  auth.role = 'finance'
  const finance = renderPage('?scope=entity:e1&period=2026-02')
  expect(await screen.findByText('Example Entity · Closed')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Reopen' })).toBeNull()
  finance.unmount()

  auth.role = 'admin'
  renderPage('?scope=entity:e1&period=2026-02')
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'Reopen' }))
  const dialog = within(await screen.findByRole('dialog', { name: /reopen/i }))
  expect(payload).toBeUndefined()
  await user.type(dialog.getByRole('textbox', { name: /reason/i }), 'Late bank fee')
  await waitFor(() => expect(dialog.getByRole('button', { name: 'Confirm reopen' })).toBeEnabled())
  await user.click(dialog.getByRole('button', { name: 'Confirm reopen' }))
  await waitFor(() => expect(payload).toEqual({ entity: 'e1', period: '2026-02', reason: 'Late bank fee' }))
  expect(await screen.findByText('Example Entity · Open')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Reopen' })).toBeNull()
})

it('shows statement balance and zero difference beside the closed full-period account closing', async () => {
  registerReferences()
  server.use(http.get(`${apiBaseUrl}/finance/recap/`, () => HttpResponse.json({
    ...emptyListing, scope: 'entity:e1', statuses: [{ entity: 'e1', status: 'CLOSED', closed_at: null }],
    opening: '0.00', closing: '0.00', statement_balance: '0.00', difference: '0.00',
  })))
  renderPage('?scope=entity:e1&period=2026-02&account=bank-1')
  const closing = await screen.findByText('Closing')
  const statement = screen.getByText('Statement balance')
  const difference = screen.getByText('Difference')
  expect(closing.nextElementSibling).toHaveTextContent(/0/)
  expect(statement.nextElementSibling).toHaveTextContent(/0/)
  expect(difference.nextElementSibling).toHaveTextContent(/0/)
})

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

async function openCloseDialogWithWarning(warning: object) {
  auth.role = 'finance'
  registerReferences()
  const posted: unknown[] = []
  server.use(
    http.get(`${apiBaseUrl}/finance/recap/`, () => HttpResponse.json({
      ...emptyListing, scope: 'entity:e1', statuses: [{ entity: 'e1', status: 'OPEN', closed_at: null }],
    })),
    http.get(`${apiBaseUrl}/finance/periods/close-check/`, () => HttpResponse.json({
      blockers: [], warnings: [warning], empty: false,
      accounts: [{ id: 'bank-1', closing: '0.00', prefill: null, prefill_source: null }],
    })),
    http.post(`${apiBaseUrl}/finance/periods/close/`, async ({ request }) => {
      posted.push(await request.json())
      return HttpResponse.json({ scope: 'entity:e1', period: emptyListing.period, statuses: [], warnings: [] })
    }),
  )
  renderPage('?scope=entity:e1&period=2026-02')
  await userEvent.click(await screen.findByRole('button', { name: 'Close' }))
  return { dialog: within(await screen.findByRole('dialog', { name: /close/i })), posted }
}

const saleWarning = {
  order: 'order-uuid-1', order_number: 'SO-0042', confirmed_at: '2026-02-05T18:15:00Z', products: ['Blue Mug', 'Red Cap'],
}

it('warns about stock received after a sale in plain words without blocking the close', async () => {
  const { dialog, posted } = await openCloseDialogWithWarning({ code: 'stock_received_after_sale', ...saleWarning })
  const warning = await dialog.findByText('Warning: order SO-0042, confirmed 6 Feb 2026, 01:15 WIB, used stock received after the sale date: Blue Mug, Red Cap.')
  expect(warning.closest('[role="dialog"]')).not.toHaveTextContent(/stock_received|stock received after sale|order-uuid-1|2026-02-05T18/)
  await userEvent.type(dialog.getByLabelText(/statement balance.*bank/i), '0')
  await userEvent.click(dialog.getByRole('button', { name: 'Close period' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(posted).toEqual([{ entity: 'e1', period: '2026-02', confirm_empty: false, statement_balances: [{ account: 'bank-1', amount: '0' }] }])
})

it('keeps the generic rendering for a stale receivable warning', async () => {
  const { dialog } = await openCloseDialogWithWarning({ code: 'stale_receivable', ...saleWarning })
  expect(await dialog.findByText(/Warning: stale receivable/)).toHaveTextContent('Warning: stale receivable — Order ID: order-uuid-1 · Order number: SO-0042 · Confirmed at: 2026-02-05T18:15:00Z · Products: Blue Mug, Red Cap')
})
