import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { delay, http, HttpResponse } from 'msw'
import { afterEach, expect, it, vi } from 'vitest'
import { apiBaseUrl, registerApiServer } from '../../../test/apiHookTestUtils'
import { server } from '../../../test/mswServer'
import { authSession } from '../../../test/queryHookFixtures'
import RecapPage from '../RecapPage'

const auth = vi.hoisted(() => ({ role: 'viewer' }))
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ ...authSession(false), user: { ...authSession(false).user, role: auth.role } }),
}))

registerApiServer()

afterEach(() => { auth.role = 'viewer' })

const closedRow = {
  id: '1', action: 'CLOSED', user_name: 'Sample Closer', created_at: '2026-02-28T17:30:00Z',
  reason: null, caused_by_period: null, outdated_periods: [],
}
const rows = [
  { ...closedRow, id: '3', action: 'MARKED_OUTDATED', user_name: null, caused_by_period: '2026-01' },
  { ...closedRow, id: '2', action: 'REOPENED', user_name: 'Sample Reopener', reason: 'Late bank fee', outdated_periods: ['2026-03', '2026-04'] },
  closedRow,
]

function renderPage(search = '?scope=entity:e1&period=2026-02', status = 'OPEN') {
  server.use(
    http.get(`${apiBaseUrl}/finance/held-orders/`, () => HttpResponse.json({ count: 0, results: [] })),
    http.get(`${apiBaseUrl}/marketplace-connections/`, () => HttpResponse.json({ next: null, results: [] })),
    http.get(`${apiBaseUrl}/finance/scopes/`, () => HttpResponse.json({
      brands: [{ id: 'b1', name: 'Example Brand' }],
      entities: [{ id: 'e1', name: 'Example Entity', brand_id: 'b1' }],
    })),
    http.get(`${apiBaseUrl}/finance/cutoff/`, () => HttpResponse.json({ cutoff_day: 25, cutoff_time: '22:00:00' })),
    http.get(`${apiBaseUrl}/finance/cash-accounts/`, () => HttpResponse.json({ next: null, results: [] })),
    http.get(`${apiBaseUrl}/finance/subcategories/`, () => HttpResponse.json({ next: null, results: [] })),
    http.get(`${apiBaseUrl}/finance/openings/`, () => HttpResponse.json({ has_openings: true })),
    http.get(`${apiBaseUrl}/finance/recap/`, () => HttpResponse.json({
      scope: 'entity:e1', period: { start: '2026-01-25T22:00:00+07:00', end: '2026-02-25T22:00:00+07:00' },
      statuses: [{ entity: 'e1', status, closed_at: null }],
      count: 0, next: null, previous: null, results: [],
      totals: { in: '0.00', out: '0.00' }, opening: null, closing: null,
    })),
  )
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[`/finance/recap${search}`]}><RecapPage /></MemoryRouter>
    </QueryClientProvider>,
  )
}

async function openHistory() {
  await userEvent.click(await screen.findByRole('button', { name: 'History' }))
  return within(screen.getByRole('dialog', { name: /history/i }))
}

it('offers History to a viewer on an open month and moves focus into the dialog', async () => {
  let query: Record<string, string> = {}
  server.use(http.get(`${apiBaseUrl}/finance/periods/history/`, ({ request }) => {
    query = Object.fromEntries(new URL(request.url).searchParams)
    return HttpResponse.json({ history: [], later_closed_periods: [] })
  }))
  renderPage()
  const dialog = await openHistory()
  expect(screen.getByRole('dialog')).toContainElement(document.activeElement as HTMLElement)
  expect(await dialog.findByText('No history yet')).toBeInTheDocument()
  expect(query).toEqual({ scope: 'entity:e1', period: '2026-02' })
})

it('hides History at company scope', async () => {
  renderPage('?scope=company&period=2026-02')
  await screen.findByText('No Recap transactions match these filters.')
  expect(screen.queryByRole('button', { name: 'History' })).toBeNull()
})

it('lists history in server order with status, user, WIB time, reason and affected months', async () => {
  server.use(http.get(`${apiBaseUrl}/finance/periods/history/`, async () => {
    await delay(20)
    return HttpResponse.json({ history: rows, later_closed_periods: [] })
  }))
  renderPage()
  const dialog = await openHistory()
  expect(dialog.getByRole('status', { name: 'Loading' })).toBeInTheDocument()
  const items = await dialog.findAllByRole('listitem')
  expect(items).toHaveLength(3)
  expect(items[0]).toHaveTextContent('Marked outdated')
  expect(items[0]).toHaveTextContent('Unknown user')
  expect(items[0]).toHaveTextContent('Caused by reopening 2026-01')
  expect(items[1]).toHaveTextContent('Reopened')
  expect(items[1]).toHaveTextContent('Sample Reopener')
  expect(items[1]).toHaveTextContent('Late bank fee')
  expect(items[1]).toHaveTextContent('Made outdated: 2026-03, 2026-04')
  expect(items[2]).toHaveTextContent('Closed')
  expect(items[2]).toHaveTextContent('Sample Closer')
  const time = within(items[2]).getByText('1 Mar 2026, 00:30 WIB')
  expect(time.tagName).toBe('TIME')
  expect(time).toHaveAttribute('datetime', '2026-02-28T17:30:00Z')
})

it('lets a keyboard user reach the history list to scroll it', async () => {
  server.use(http.get(`${apiBaseUrl}/finance/periods/history/`, () => HttpResponse.json({ history: rows, later_closed_periods: [] })))
  renderPage()
  const dialog = await openHistory()
  const list = await dialog.findByRole('list', { name: 'History' })
  await userEvent.tab()
  expect(list).toHaveFocus()
})

it('shows a history error and recovers on retry', async () => {
  let fail = true
  server.use(http.get(`${apiBaseUrl}/finance/periods/history/`, () => fail
    ? HttpResponse.json({ detail: 'History unavailable' }, { status: 500 })
    : HttpResponse.json({ history: [closedRow], later_closed_periods: [] })))
  renderPage()
  const dialog = await openHistory()
  expect(await dialog.findByText('History unavailable')).toBeInTheDocument()
  expect(dialog.queryByText('No history yet')).toBeNull()
  fail = false
  await userEvent.click(dialog.getByRole('button', { name: 'Retry' }))
  await waitFor(() => expect(dialog.getByText('Sample Closer')).toBeInTheDocument())
})

type Reply = () => Response | Promise<Response>
const later = (months: string[]) => HttpResponse.json({ history: [], later_closed_periods: months })

async function openReopen(history: Reply = () => later([])) {
  auth.role = 'admin'
  server.use(http.get(`${apiBaseUrl}/finance/periods/history/`, history))
  renderPage('?scope=entity:e1&period=2026-02', 'CLOSED')
  await userEvent.click(await screen.findByRole('button', { name: 'Reopen' }))
  const dialog = within(screen.getByRole('dialog', { name: /reopen/i }))
  return {
    dialog,
    reason: dialog.getByRole('textbox', { name: /reason/i }),
    confirm: dialog.getByRole('button', { name: 'Confirm reopen' }),
  }
}

async function submitReason(reason: HTMLElement, confirm: HTMLElement) {
  await waitFor(() => expect(confirm).toBeEnabled())
  await userEvent.type(reason, 'Late bank fee')
  await userEvent.click(confirm)
}

function captureReopen(reply: Reply = () => new HttpResponse(null, { status: 200 })) {
  const bodies: unknown[] = []
  server.use(http.post(`${apiBaseUrl}/finance/periods/reopen/`, async ({ request }) => {
    bodies.push(await request.json())
    return reply()
  }))
  return bodies
}

it('focuses the reason and lists the later months that will become outdated', async () => {
  const { dialog, reason, confirm } = await openReopen(() => later(['2026-03', '2026-04']))
  expect(reason).toHaveFocus()
  expect(await dialog.findByText('These later months will become outdated:')).toBeInTheDocument()
  expect(dialog.getAllByRole('listitem').map(item => item.textContent)).toEqual(['2026-03', '2026-04'])
  expect(confirm).toBeEnabled()
})

it.each([
  ['blank', '', 'Reason is required.'],
  ['whitespace-only', '   ', 'Reason is required.'],
  ['501-character', 'x'.repeat(501), 'Reason must be 500 characters or fewer.'],
])('refuses a %s reason and keeps focus on it', async (_, value, message) => {
  const bodies = captureReopen()
  const { dialog, reason, confirm } = await openReopen()
  expect(await dialog.findByText('No later months will become outdated.')).toBeInTheDocument()
  if (value) fireEvent.change(reason, { target: { value } })
  await userEvent.click(confirm)
  expect(await dialog.findByText(message)).toBeInTheDocument()
  expect(reason).toHaveFocus()
  expect(reason).toHaveAttribute('aria-invalid', 'true')
  expect(reason).toHaveAccessibleDescription(message)
  expect(bodies).toEqual([])
})

it('sends the trimmed reason once and disables the buttons while saving', async () => {
  let release: () => void = () => {}
  const gate = new Promise<void>(resolve => { release = resolve })
  const bodies = captureReopen(async () => {
    await gate
    return new HttpResponse(null, { status: 200 })
  })
  const { dialog, reason, confirm } = await openReopen()
  await waitFor(() => expect(confirm).toBeEnabled())
  await userEvent.type(reason, '  Late bank fee  ')
  await userEvent.dblClick(confirm)
  await waitFor(() => expect(confirm).toBeDisabled())
  expect(confirm).toHaveTextContent('Reopening…')
  expect(dialog.getByRole('button', { name: 'Cancel' })).toBeDisabled()
  expect(reason).toBeEnabled()
  await userEvent.keyboard('{Escape}')
  expect(screen.getByRole('dialog', { name: /reopen/i })).toBeInTheDocument()
  release()
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(bodies).toEqual([{ entity: 'e1', period: '2026-02', reason: 'Late bank fee' }])
})

it('blocks confirming until the later months load, and recovers on retry', async () => {
  let fail = true
  const { dialog, reason, confirm } = await openReopen(() => fail
    ? HttpResponse.json({ detail: 'History unavailable' }, { status: 500 })
    : later(['2026-03']))
  expect(await dialog.findByText('Could not load the later closed months.')).toBeInTheDocument()
  expect(dialog.queryByText('No later months will become outdated.')).toBeNull()
  expect(confirm).toBeDisabled()
  await userEvent.type(reason, 'Late bank fee')
  fail = false
  await userEvent.click(dialog.getByRole('button', { name: 'Retry' }))
  expect(await dialog.findByText('2026-03')).toBeInTheDocument()
  expect(reason).toHaveValue('Late bank fee')
  expect(confirm).toBeEnabled()
})

it('never presents a cached list of later months as current', async () => {
  auth.role = 'admin'
  let calls = 0
  let release: () => void = () => {}
  const gate = new Promise<void>(resolve => { release = resolve })
  server.use(http.get(`${apiBaseUrl}/finance/periods/history/`, async () => {
    if (++calls === 1) return later(['2026-03'])
    await gate
    return HttpResponse.json({ detail: 'History unavailable' }, { status: 500 })
  }))
  renderPage('?scope=entity:e1&period=2026-02', 'CLOSED')
  const history = await openHistory()
  await history.findByText('No history yet')
  await userEvent.click(history.getByRole('button', { name: 'Close' }))
  await userEvent.click(screen.getByRole('button', { name: 'Reopen' }))
  const dialog = within(screen.getByRole('dialog', { name: /reopen/i }))
  expect(dialog.getByRole('status', { name: 'Loading' })).toBeInTheDocument()
  expect(dialog.queryByText('2026-03')).toBeNull()
  expect(dialog.getByRole('button', { name: 'Confirm reopen' })).toBeDisabled()
  release()
  expect(await dialog.findByText('Could not load the later closed months.')).toBeInTheDocument()
  expect(dialog.queryByText('2026-03')).toBeNull()
  expect(dialog.getByRole('button', { name: 'Confirm reopen' })).toBeDisabled()
})

it('shows a server reason error under the field and focuses it', async () => {
  captureReopen(() => HttpResponse.json({ reason: ['Reason rejected by server.'] }, { status: 400 }))
  const { dialog, reason, confirm } = await openReopen()
  await submitReason(reason, confirm)
  expect(await dialog.findByText('Reason rejected by server.')).toBeInTheDocument()
  expect(reason).toHaveFocus()
  expect(reason).toHaveAccessibleDescription('Reason rejected by server.')
  expect(dialog.queryByRole('alert')).toBeNull()
})

it('keeps a server period error visible and clears it on the next submit', async () => {
  captureReopen(() => HttpResponse.json({ period: 'Imported history cannot be reopened' }, { status: 400 }))
  const { dialog, reason, confirm } = await openReopen()
  await submitReason(reason, confirm)
  const alert = await dialog.findByRole('alert')
  expect(alert).toHaveTextContent('Imported history cannot be reopened')
  await waitFor(() => expect(alert).toHaveFocus())
  await userEvent.clear(reason)
  await userEvent.click(confirm)
  expect(await dialog.findByText('Reason is required.')).toBeInTheDocument()
  expect(dialog.queryByRole('alert')).toBeNull()
})

it.each([
  ['a statement balance error', { statement_balances: ['Balance rejected.'] }, 'Balance rejected.'],
  ['any other error', { period: 'Period cannot be closed.' }, 'Period cannot be closed.'],
])('moves focus into the close dialog and, after %s, to what needs attention', async (_, body, message) => {
  auth.role = 'finance'
  server.use(
    http.get(`${apiBaseUrl}/finance/periods/close-check/`, () => HttpResponse.json({
      blockers: [], warnings: [], empty: false,
      accounts: [
        { id: 'bank-1', closing: '0.00', prefill: '1.00', prefill_source: null },
        { id: 'bank-2', closing: '0.00', prefill: '2.00', prefill_source: null },
      ],
    })),
    http.post(`${apiBaseUrl}/finance/periods/close/`, () => HttpResponse.json(body, { status: 400 })),
  )
  renderPage()
  server.use(http.get(`${apiBaseUrl}/finance/cash-accounts/`, () => HttpResponse.json({ next: null, results: [
    { id: 'bank-1', name: 'Bank', is_active: true, business_entity_id: 'e1' },
    { id: 'bank-2', name: 'Wallet', is_active: true, business_entity_id: 'e1' },
  ] })))
  await userEvent.click(await screen.findByRole('button', { name: 'Close' }))
  expect(screen.getByRole('dialog', { name: /close period/i })).toContainElement(document.activeElement as HTMLElement)
  const dialog = within(screen.getByRole('dialog'))
  const submit = dialog.getByRole.bind(dialog, 'button', { name: 'Close period' })
  await waitFor(() => expect(submit()).toBeEnabled())
  await userEvent.click(submit())
  const alert = await dialog.findByText(new RegExp(message))
  await waitFor(() => expect('statement_balances' in body ? dialog.getByLabelText(/statement balance.*bank/i) : alert).toHaveFocus())
})

it.each([
  ['a network failure', () => HttpResponse.error(), 'Network error. Please check your connection.'],
  ['a server failure', () => HttpResponse.json({ detail: 'Reopen failed.' }, { status: 500 }), 'Reopen failed.'],
])('shows and focuses the message after %s', async (_, reply, message) => {
  captureReopen(reply)
  const { dialog, reason, confirm } = await openReopen()
  await submitReason(reason, confirm)
  const alert = await dialog.findByRole('alert')
  expect(alert).toHaveTextContent(message)
  await waitFor(() => expect(alert).toHaveFocus())
})

it('accepts and sends a reason of exactly 500 characters', async () => {
  const bodies = captureReopen()
  const { reason, confirm } = await openReopen()
  await waitFor(() => expect(confirm).toBeEnabled())
  fireEvent.change(reason, { target: { value: 'x'.repeat(500) } })
  await userEvent.click(confirm)
  await waitFor(() => expect(bodies).toEqual([{ entity: 'e1', period: '2026-02', reason: 'x'.repeat(500) }]))
})

it.each([
  ['finance', 'OPEN', 'Close'],
  ['admin', 'OPEN', 'Close'],
  ['admin', 'CLOSED', 'Reopen'],
])('offers History to %s on a %s month together with %s', async (role, status, action) => {
  auth.role = role
  renderPage('?scope=entity:e1&period=2026-02', status)
  expect(await screen.findByRole('button', { name: action })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'History' })).toBeInTheDocument()
})
