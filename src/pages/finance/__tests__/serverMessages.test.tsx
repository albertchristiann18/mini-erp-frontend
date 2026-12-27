/**
 * The server's own words must reach the user. Every case replies through MSW, so the real
 * axios interceptor shapes the error; a hand-made rejected value would hide the bug.
 */
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, expect, it, vi } from 'vitest'
import { toast } from '../../../lib/toast'
import { apiBaseUrl, createAuthQueryWrapper, registerApiServer } from '../../../test/apiHookTestUtils'
import { server } from '../../../test/mswServer'
import { RecordPaymentModal } from '../RecordPaymentModal'
import { SettleReceivableModal } from '../SettleReceivableModal'

vi.mock('../../../lib/toast', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

registerApiServer()
beforeEach(() => vi.clearAllMocks())

const reason = 'The period is closed.'

it.each([{ error: reason }, { detail: reason }])('says why a payment was not recorded: %j', async (body) => {
  server.use(
    http.get(`${apiBaseUrl}/finance/cash-accounts/`, () => HttpResponse.json({
      count: 1, next: null, previous: null,
      results: [{ id: 'bank-1', name: 'Main bank', business_entity_id: 'e1', is_active: true }],
    })),
    http.post(`${apiBaseUrl}/accounts-payable/ap1/record-payment/`, () => HttpResponse.json(body, { status: 400 })),
  )
  const user = userEvent.setup()
  render(<RecordPaymentModal open onClose={vi.fn()} apId="ap1" remainingAmount={500000} entityId="e1" entityName="Example Entity" />,
    { wrapper: createAuthQueryWrapper() })
  await user.type(screen.getByPlaceholderText('0'), '100000')
  await user.click(await screen.findByRole('combobox', { name: /cash account/i }))
  await user.click(screen.getByRole('option', { name: 'Main bank' }))
  await user.click(screen.getByRole('button', { name: 'Record Payment' }))

  await waitFor(() => expect(toast.error).toHaveBeenCalledWith(reason))
})

it.each([{ error: reason }, { detail: reason }])('says why a receivable was not settled: %j', async (body) => {
  server.use(http.post(`${apiBaseUrl}/accounts-receivable/ar1/settle/`, () =>
    HttpResponse.json(body, { status: 400 })))
  const user = userEvent.setup()
  render(<SettleReceivableModal open onClose={vi.fn()} arId="ar1" expectedAmount={1000000} settledAmount={0} />,
    { wrapper: createAuthQueryWrapper() })
  await user.click(screen.getByRole('button', { name: 'Settle' }))

  await waitFor(() => expect(toast.error).toHaveBeenCalledWith(reason))
})
