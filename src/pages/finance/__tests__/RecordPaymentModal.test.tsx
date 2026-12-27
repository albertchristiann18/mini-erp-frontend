import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from '../../../contexts/AuthContext'
import { jakartaDay } from '../../../hooks/finance/financePeriod'
import { toast } from '../../../lib/toast'
import { apiBaseUrl, createAuthQueryWrapper, registerApiServer } from '../../../test/apiHookTestUtils'
import { server } from '../../../test/mswServer'
import AccountsPayablePage from '../AccountsPayablePage'
import { RecordPaymentModal } from '../RecordPaymentModal'

vi.mock('../../../lib/toast', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

registerApiServer()
beforeEach(() => vi.clearAllMocks())
afterEach(() => vi.useRealTimers())

const account = (id: string, name: string, is_active = true) => ({ id, name, is_active, business_entity_id: 'e1' })
const page = (results: unknown[]) => HttpResponse.json({ count: results.length, next: null, previous: null, results })

let requestedEntities: (string | null)[] = []
let payments: Record<string, unknown>[] = []

function serveAccounts(results = [account('bank-1', 'Main bank'), account('old-1', 'Old bank', false)]) {
  server.use(http.get(`${apiBaseUrl}/finance/cash-accounts/`, ({ request }) => {
    requestedEntities.push(new URL(request.url).searchParams.get('entity'))
    return page(results)
  }))
}

function servePayments(...replies: [number, object][]) {
  server.use(http.post(`${apiBaseUrl}/accounts-payable/ap1/record-payment/`, async ({ request }) => {
    payments.push(await request.json() as Record<string, unknown>)
    const [status, body] = replies[payments.length - 1] ?? [200, {}]
    return HttpResponse.json(body, { status })
  }))
}

beforeEach(() => {
  requestedEntities = []
  payments = []
})

const CONFLICT = 'This payment may already be recorded. Close this window and check the bill before trying again.'

function openDialog(entityId: string | null = 'e1', onClose = vi.fn()) {
  render(
    <RecordPaymentModal open onClose={onClose} apId="ap1" remainingAmount={500000}
      entityId={entityId} entityName={entityId && 'Example Entity'} />,
    { wrapper: createAuthQueryWrapper() },
  )
}

function openAt(instant: string) {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(instant))
  openDialog()
}

const submit = () => screen.getByRole('button', { name: 'Record Payment' })
const dateInput = () => screen.getByLabelText(/payment date/i)

async function fill(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByPlaceholderText('0'), '100000')
  await user.click(await screen.findByRole('combobox', { name: /cash account/i }))
  await user.click(await screen.findByRole('option', { name: 'Main bank' }))
}

describe('cash account', () => {
  it('lists only the active accounts of the bill entity, with none preselected', async () => {
    serveAccounts()
    const user = userEvent.setup()
    openDialog()

    const select = await screen.findByRole('combobox', { name: /cash account/i })
    expect(select).toHaveTextContent('Select a cash account')
    await user.click(select)

    expect(screen.getAllByRole('option').map(option => option.textContent)).toEqual(['Main bank'])
    expect(requestedEntities).toEqual(['e1'])
  })

  it('is required', async () => {
    serveAccounts()
    const user = userEvent.setup()
    openDialog()
    await screen.findByRole('combobox', { name: /cash account/i })
    await user.type(screen.getByPlaceholderText('0'), '100000')
    await user.click(submit())

    await waitFor(() => expect(screen.getAllByText('Select a cash account')).toHaveLength(2))
    expect(payments).toEqual([])
  })

  it('blocks saving when the bill has no business entity, without loading accounts', () => {
    openDialog(null)

    expect(screen.getByText('This order has no business entity, so it cannot be paid from a cash account. Set the entity on the order first.')).toBeInTheDocument()
    expect(submit()).toBeDisabled()
    expect(requestedEntities).toEqual([])
  })

  it('blocks saving when the entity has no active account', async () => {
    serveAccounts([account('old-1', 'Old bank', false)])
    openDialog()

    expect(await screen.findByText('No active cash account for Example Entity.')).toBeInTheDocument()
    expect(submit()).toBeDisabled()
  })

  it('shows loading, then a load error that can be retried', async () => {
    server.use(http.get(`${apiBaseUrl}/finance/cash-accounts/`, () =>
      HttpResponse.json({ detail: 'Accounts unavailable.' }, { status: 500 })))
    const user = userEvent.setup()
    openDialog()

    expect(screen.getByRole('status', { name: /loading/i })).toBeInTheDocument()
    expect(await screen.findByText('Accounts unavailable.')).toBeInTheDocument()
    expect(submit()).toBeDisabled()

    serveAccounts()
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByRole('combobox', { name: /cash account/i })).toBeInTheDocument()
    expect(submit()).toBeEnabled()
  })

  it('shows the server refusal of the account', async () => {
    serveAccounts()
    servePayments([400, { error: 'Use an active cash account of the buying entity.' }])
    const user = userEvent.setup()
    openDialog()
    await fill(user)
    await user.click(submit())

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Use an active cash account of the buying entity.'))
  })

  it('offers exactly the cash, transfer and e-wallet methods', async () => {
    serveAccounts()
    const user = userEvent.setup()
    openDialog()
    await user.click(screen.getAllByRole('combobox').find(box => box.textContent === 'TRANSFER')!)

    expect(screen.getAllByRole('option').map(option => option.textContent)).toEqual(['CASH', 'TRANSFER', 'EWALLET'])
  })
})

describe('closing', () => {
  it('stays open while saving and closes after the save', async () => {
    serveAccounts()
    let release = () => {}
    const held = new Promise<void>(resolve => { release = resolve })
    server.use(http.post(`${apiBaseUrl}/accounts-payable/ap1/record-payment/`, async () => {
      await held
      return HttpResponse.json({})
    }))
    const user = userEvent.setup()
    const onClose = vi.fn()
    openDialog('e1', onClose)
    await fill(user)
    await user.click(submit())
    await screen.findByRole('button', { name: 'Recording...' })

    await user.keyboard('{Escape}')
    expect(onClose).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.pointerDown(document.body)
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()

    release()
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
  })

  it('uses a new request id after closing and opening again', async () => {
    serveAccounts()
    servePayments([400, { error: 'Refused.' }], [400, { error: 'Refused.' }])
    server.use(http.get(`${apiBaseUrl}/accounts-payable/`, () => page([{
      id: 'ap1', po_number: 'PO-001', status: 'UNPAID', total_amount: 500000, paid_amount: 0,
      remaining_amount: 500000, buying_entity_id: 'e1', buying_entity_name: 'Example Entity',
    }])))
    const user = userEvent.setup()
    render(
      <AuthContext.Provider value={{
        user: { id: 1, username: 'payer', email: '', is_staff: false, company_id: 'c1', company_name: 'Co', role: 'finance' },
        tokens: null, isLoading: false, login: vi.fn(), logout: vi.fn(), refreshUser: vi.fn(),
      }}>
        <AccountsPayablePage />
      </AuthContext.Provider>,
      { wrapper: createAuthQueryWrapper() },
    )

    for (const sent of [1, 2]) {
      await user.click(await screen.findByRole('button', { name: 'Pay' }))
      await fill(user)
      await user.click(submit())
      await waitFor(() => expect(payments).toHaveLength(sent))
      await waitFor(() => expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled())
      await user.click(screen.getByRole('button', { name: 'Cancel' }))
    }

    expect(payments[1].request_id).not.toBe(payments[0].request_id)
  })
})

describe('request', () => {
  it('sends the chosen account, a request id and the opening moment for today', async () => {
    serveAccounts()
    servePayments()
    const user = userEvent.setup()
    openAt('2026-12-24T18:00:00Z') // 25 December, 01:00 in Jakarta
    await fill(user)
    await user.click(submit())

    await waitFor(() => expect(payments).toHaveLength(1))
    expect(payments[0]).toEqual({
      amount: 100000, payment_method: 'TRANSFER', payment_date: '2026-12-25', note: '',
      cash_account_id: 'bank-1', occurred_at: '2026-12-24T18:00:00.000Z', request_id: expect.any(String),
    })
    expect(jakartaDay(payments[0].occurred_at as string)).toBe(payments[0].payment_date)
  })

  it.each([
    ['an earlier date', '2026-12-25T03:00:00Z', '2026-12-20'],
    ['the new day after midnight passed', '2026-12-25T16:59:00Z', '2026-12-26'],
  ])('sends Jakarta midnight for %s', async (_, openedAt, date) => {
    serveAccounts()
    servePayments()
    const user = userEvent.setup()
    openAt(openedAt)
    await fill(user)
    vi.setSystemTime(new Date('2026-12-25T17:01:00Z'))
    fireEvent.change(dateInput(), { target: { value: date } })
    await user.click(submit())

    await waitFor(() => expect(payments).toHaveLength(1))
    expect(payments[0]).toMatchObject({ payment_date: date, occurred_at: `${date}T00:00:00+07:00` })
  })

  it('keeps the opening moment when midnight passes before saving', async () => {
    serveAccounts()
    servePayments()
    const user = userEvent.setup()
    openAt('2026-12-25T16:59:00Z')
    await fill(user)
    vi.setSystemTime(new Date('2026-12-25T17:01:00Z'))
    await user.click(submit())

    await waitFor(() => expect(payments).toHaveLength(1))
    expect(payments[0]).toMatchObject({ payment_date: '2026-12-25', occurred_at: '2026-12-25T16:59:00.000Z' })
  })

  it('refuses a future date', async () => {
    serveAccounts()
    const user = userEvent.setup()
    openAt('2026-12-25T03:00:00Z')
    await fill(user)
    expect(dateInput()).toHaveAttribute('max', '2026-12-25')
    fireEvent.change(dateInput(), { target: { value: '2026-12-26' } })
    fireEvent.submit(submit().closest('form')!)

    expect(await screen.findByText('Date cannot be in the future')).toBeInTheDocument()
    expect(dateInput()).toHaveAttribute('aria-invalid', 'true')
    expect(dateInput()).toHaveAccessibleDescription('Date cannot be in the future')
    expect(payments).toEqual([])
  })

  it('retries with the same request id and moment', async () => {
    serveAccounts()
    servePayments([500, { detail: 'Server error.' }])
    const user = userEvent.setup()
    openDialog()
    await fill(user)
    await user.click(submit())
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(CONFLICT))
    await user.click(submit())

    await waitFor(() => expect(payments).toHaveLength(2))
    expect(payments[1]).toEqual(payments[0])
  })

  it('says a closed month needs another date', async () => {
    serveAccounts()
    servePayments([409, { code: 'period_closed' }])
    const user = userEvent.setup()
    openDialog()
    await fill(user)
    await user.click(submit())

    expect(await screen.findByText('This month is closed. Choose a date in an open month.')).toBeInTheDocument()
  })

  it('warns that a conflicting payment may already be recorded', async () => {
    serveAccounts()
    servePayments([409, { code: 'request_id_conflict' }])
    const user = userEvent.setup()
    openDialog()
    await fill(user)
    await user.click(submit())

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(CONFLICT))
  })

  it.each([
    ['the reply is lost', () => HttpResponse.error()],
    ['the server fails', () => HttpResponse.json({ error: 'Boom.' }, { status: 502 })],
  ])('warns that the payment may be recorded when %s', async (_, reply) => {
    serveAccounts()
    server.use(http.post(`${apiBaseUrl}/accounts-payable/ap1/record-payment/`, reply))
    const user = userEvent.setup()
    openDialog()
    await fill(user)
    await user.click(submit())

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(CONFLICT))
  })
})
