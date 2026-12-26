/**
 * Tests covering the applyApiErrors wiring in the finance form modals.
 * The generic applyApiErrors helper is unit-tested separately; these tests
 * verify each modal correctly surfaces server field errors on the right fields
 * and toasts non-field errors.
 */
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { vi, it, expect, describe, beforeAll } from 'vitest'
import { RecordPaymentModal } from '../RecordPaymentModal'
import { SettleReceivableModal } from '../SettleReceivableModal'

// Pointer event polyfill for Radix Select/Dialog
beforeAll(() => {
  if (!Element.prototype.hasPointerCapture) {
    Element.prototype.hasPointerCapture = vi.fn()
  }
  if (!Element.prototype.setPointerCapture) {
    Element.prototype.setPointerCapture = vi.fn()
  }
  if (!Element.prototype.releasePointerCapture) {
    Element.prototype.releasePointerCapture = vi.fn()
  }
  if (!Element.prototype.scrollIntoView) {
    Element.prototype.scrollIntoView = vi.fn()
  }
})

vi.mock('../../../hooks/api/useFinance', () => ({
  useRecordPayment: vi.fn(),
  useSettleReceivable: vi.fn(),
}))

vi.mock('../../../hooks/api/useRecap', () => ({
  useFinanceCashAccounts: () => ({
    data: [{ id: 'bank-1', name: 'Main bank', business_entity_id: 'e1', is_active: true }],
    isError: false, error: null, refetch: vi.fn(),
  }),
}))

vi.mock('../../../lib/toast', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}))

import { useRecordPayment, useSettleReceivable } from '../../../hooks/api/useFinance'
import { toast } from '../../../lib/toast'

function wrapper({ children }: { children: React.ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>
}

// ─── RecordPaymentModal ──────────────────────────────────────────────────────

async function chooseAccount() {
  await userEvent.click(screen.getByRole('combobox', { name: /cash account/i }))
  await userEvent.click(screen.getByRole('option', { name: 'Main bank' }))
}

it('dates a new payment with the Jakarta day just after midnight in Jakarta', () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-24T18:00:00Z'))
  vi.mocked(useRecordPayment).mockReturnValue({ mutateAsync: vi.fn(), isPending: false } as never)
  render(<RecordPaymentModal open={true} onClose={vi.fn()} apId="ap1" remainingAmount={500000} entityId="e1" entityName="Example Entity" />, { wrapper })
  vi.useRealTimers()

  expect(screen.getByDisplayValue('2026-12-25')).toBeInTheDocument()
})

describe('RecordPaymentModal — applyApiErrors wiring', () => {
  it('surfaces field error on amount field when server returns fieldErrors', async () => {
    const mutateAsync = vi.fn().mockRejectedValue({
      status: 400,
      message: 'Validation failed.',
      fieldErrors: { amount: 'Amount exceeds remaining balance.' },
    })
    vi.mocked(useRecordPayment).mockReturnValue({ mutateAsync, isPending: false } as never)

    render(
      <RecordPaymentModal open={true} onClose={vi.fn()} apId="ap1" remainingAmount={500000} entityId="e1" entityName="Example Entity" />,
      { wrapper },
    )

    const amountInput = screen.getByPlaceholderText('0')
    await userEvent.clear(amountInput)
    await userEvent.type(amountInput, '100000')
    await chooseAccount()

    await userEvent.click(screen.getByRole('button', { name: /record payment/i }))

    await waitFor(() => {
      expect(screen.getByText('Amount exceeds remaining balance.')).toBeInTheDocument()
    })
  })

  it('calls toast.error for non-field API error', async () => {
    const mutateAsync = vi.fn().mockRejectedValue({
      status: 500,
      message: 'Server error.',
    })
    vi.mocked(useRecordPayment).mockReturnValue({ mutateAsync, isPending: false } as never)

    render(
      <RecordPaymentModal open={true} onClose={vi.fn()} apId="ap1" remainingAmount={500000} entityId="e1" entityName="Example Entity" />,
      { wrapper },
    )

    const amountInput = screen.getByPlaceholderText('0')
    await userEvent.clear(amountInput)
    await userEvent.type(amountInput, '100000')
    await chooseAccount()

    await userEvent.click(screen.getByRole('button', { name: /record payment/i }))

    await waitFor(() => {
      expect(vi.mocked(toast.error)).toHaveBeenCalled()
    })
  })
})

// ─── SettleReceivableModal ───────────────────────────────────────────────────

describe('SettleReceivableModal — applyApiErrors wiring', () => {
  it('surfaces field error on settled_amount field when server returns fieldErrors', async () => {
    const mutateAsync = vi.fn().mockRejectedValue({
      status: 400,
      message: 'Validation failed.',
      fieldErrors: { settled_amount: 'Invalid settlement amount.' },
    })
    vi.mocked(useSettleReceivable).mockReturnValue({ mutateAsync, isPending: false } as never)

    render(
      <SettleReceivableModal
        open={true}
        onClose={vi.fn()}
        arId="ar1"
        expectedAmount={1000000}
        settledAmount={0}
      />,
      { wrapper },
    )

    await userEvent.click(screen.getByRole('button', { name: /^settle$/i }))

    await waitFor(() => {
      expect(screen.getByText('Invalid settlement amount.')).toBeInTheDocument()
    })
  })

  it('calls toast.error for non-field API error', async () => {
    const mutateAsync = vi.fn().mockRejectedValue({
      status: 500,
      message: 'Server error.',
    })
    vi.mocked(useSettleReceivable).mockReturnValue({ mutateAsync, isPending: false } as never)

    render(
      <SettleReceivableModal
        open={true}
        onClose={vi.fn()}
        arId="ar1"
        expectedAmount={1000000}
        settledAmount={0}
      />,
      { wrapper },
    )

    await userEvent.click(screen.getByRole('button', { name: /^settle$/i }))

    await waitFor(() => {
      expect(vi.mocked(toast.error)).toHaveBeenCalled()
    })
  })
})
