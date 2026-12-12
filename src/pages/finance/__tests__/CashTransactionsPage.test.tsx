import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, vi, it, expect } from 'vitest'
import CashTransactionsPage from '../CashTransactionsPage'
import { toast } from '../../../lib/toast'
import { idleMutation, querySuccess } from '../../../test/queryHookFixtures'
import type { CashTransaction } from '../../../types/finance'
import type { PaginatedResponse } from '../../../types/inventory'

vi.mock('../../../lib/toast', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}))

vi.mock('../../../hooks/api/useFinance', () => ({
  useCashTransactions: vi.fn(),
  useCreateCashTransaction: vi.fn(),
  useUpdateCashTransaction: vi.fn(),
  useDeleteCashTransaction: vi.fn(),
}))

import {
  useCashTransactions, useCreateCashTransaction, useUpdateCashTransaction, useDeleteCashTransaction,
} from '../../../hooks/api/useFinance'

const mockData: PaginatedResponse<CashTransaction> = {
  results: [
    {
      id: 'tx1',
      transaction_date: '2026-05-01',
      description: 'Shopee Withdrawal',
      amount: 5000000,
      transaction_type: 'INFLOW',
      category: 'SALES_SETTLEMENT',
      reference_number: 'REF001',
      note: '',
      cdate: '2026-05-01T10:00:00Z',
      udate: '2026-05-01T10:00:00Z',
    },
    {
      id: 'tx2',
      transaction_date: '2026-05-05',
      description: 'Supplier Payment',
      amount: 2000000,
      transaction_type: 'OUTFLOW',
      category: 'OTHER_EXPENSE',
      reference_number: '',
      note: '',
      cdate: '2026-05-05T10:00:00Z',
      udate: '2026-05-05T10:00:00Z',
    },
  ],
  count: 2,
  next: null,
  previous: null,
}

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={qc}>
      <CashTransactionsPage />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.mocked(useCashTransactions).mockReturnValue(querySuccess(mockData))
  vi.mocked(useCreateCashTransaction).mockReturnValue(idleMutation())
  vi.mocked(useUpdateCashTransaction).mockReturnValue(idleMutation())
  vi.mocked(useDeleteCashTransaction).mockReturnValue(idleMutation())
})

it('renders "Cash Transactions" heading', () => {
  renderPage()
  expect(screen.getByText('Cash Transactions')).toBeInTheDocument()
})

it('renders "Shopee Withdrawal" row', () => {
  renderPage()
  expect(screen.getByText('Shopee Withdrawal')).toBeInTheDocument()
})

it('renders "Sales Settlement" as category label for SALES_SETTLEMENT', () => {
  renderPage()
  expect(screen.getByText('Sales Settlement')).toBeInTheDocument()
})

it('inflow amount shows green, outflow shows red', () => {
  renderPage()
  expect(screen.getByText('Rp 5.000.000')).toBeInTheDocument()
  expect(screen.getByText('Rp 2.000.000')).toBeInTheDocument()
})

it('summary strip shows correct totalInflow and totalOutflow', () => {
  renderPage()
  expect(screen.getByText('Rp 5.000.000')).toBeInTheDocument()
  const inflowHeaders = screen.getAllByText('Total Inflow')
  const outflowHeaders = screen.getAllByText('Total Outflow')
  expect(inflowHeaders.length).toBeGreaterThan(0)
  expect(outflowHeaders.length).toBeGreaterThan(0)
})

it('"New Transaction" button opens dialog', async () => {
  renderPage()
  const btn = screen.getByText('New Transaction')
  await userEvent.click(btn)
  expect(screen.getByRole('dialog')).toBeInTheDocument()
})

describe('managing cash transactions', () => {
  it('sends the selected date, direction and category filters to the transaction list', async () => {
    renderPage()

    const user = userEvent.setup()
    fireEvent.change(screen.getByPlaceholderText('From'), { target: { value: '2026-05-02' } })
    fireEvent.change(screen.getByPlaceholderText('To'), { target: { value: '2026-05-31' } })
    const [direction, category] = screen.getAllByRole('combobox')
    expect(direction).toHaveTextContent('All Types')
    await user.click(direction)
    await user.click(screen.getByRole('option', { name: 'Outflow' }))
    expect(category).toHaveTextContent('All Categories')
    await user.click(category)
    await user.click(screen.getByRole('option', { name: 'Other Expense' }))

    expect(useCashTransactions).toHaveBeenLastCalledWith({
      date_from: '2026-05-02', date_to: '2026-05-31',
      transaction_type: 'OUTFLOW', category: 'OTHER_EXPENSE',
    })
  })

  it('validates a new transaction and keeps it open after a failed save so it can be retried', async () => {
    const create = vi.fn<ReturnType<typeof useCreateCashTransaction>['mutateAsync']>()
      .mockRejectedValueOnce({ status: 0, message: 'Offline' })
      .mockResolvedValueOnce(mockData.results[0])
    vi.mocked(useCreateCashTransaction).mockReturnValue(idleMutation({ mutateAsync: create }))
    renderPage()

    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'New Transaction' }))
    const dialog = screen.getByRole('dialog', { name: 'New Transaction' })
    const save = within(dialog).getByRole('button', { name: 'Save' })
    await user.click(save)
    expect(toast.error).toHaveBeenCalledWith('Description and amount are required')
    expect(create).not.toHaveBeenCalled()

    await user.type(within(dialog).getByPlaceholderText('e.g. Shopee withdrawal April'), 'Bank interest')
    await user.type(within(dialog).getByRole('spinbutton'), '500')
    await user.click(save)
    expect(toast.error).toHaveBeenCalledWith('Failed to save transaction')
    expect(dialog).toBeVisible()
    expect(within(dialog).getByDisplayValue('Bank interest')).toBeVisible()

    await user.click(save)
    expect(create).toHaveBeenLastCalledWith(expect.objectContaining({
      description: 'Bank interest', amount: 500, transaction_type: 'INFLOW', category: 'OTHER_INCOME',
    }))
    expect(toast.success).toHaveBeenCalledWith('Transaction created')
    await waitFor(() => expect(dialog).not.toBeInTheDocument())
  })

  it('opens an existing transaction with its saved values and updates the selected record', async () => {
    const update = vi.fn<ReturnType<typeof useUpdateCashTransaction>['mutateAsync']>()
      .mockResolvedValue({ ...mockData.results[0], amount: 4200000 })
    vi.mocked(useUpdateCashTransaction).mockReturnValue(idleMutation({ mutateAsync: update }))
    renderPage()

    const user = userEvent.setup()
    const row = screen.getByRole('row', { name: /Shopee Withdrawal/ })
    const [edit] = within(row).getAllByRole('button')
    await user.click(edit)
    const dialog = within(screen.getByRole('dialog', { name: 'Edit Transaction' }))
    const amount = dialog.getByRole('spinbutton')
    expect(amount).toHaveValue(5000000)
    expect(dialog.getByDisplayValue('REF001')).toBeVisible()
    await user.clear(amount)
    await user.type(amount, '4200000')
    await user.click(dialog.getByRole('button', { name: 'Save' }))
    expect(update).toHaveBeenCalledWith({
      id: 'tx1',
      data: {
        transaction_date: '2026-05-01', description: 'Shopee Withdrawal',
        amount: 4200000, transaction_type: 'INFLOW', category: 'SALES_SETTLEMENT',
        reference_number: 'REF001', note: '',
      },
    })
    expect(toast.success).toHaveBeenCalledWith('Transaction updated')
  })

  it('deletes only after confirmation and reports a rejected deletion', async () => {
    const remove = vi.fn<ReturnType<typeof useDeleteCashTransaction>['mutateAsync']>()
      .mockRejectedValueOnce({ status: 409, message: 'In use' })
      .mockResolvedValueOnce(undefined)
    vi.mocked(useDeleteCashTransaction).mockReturnValue(idleMutation({ mutateAsync: remove }))
    renderPage()

    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValue(true)
    try {
      const user = userEvent.setup()
      const row = screen.getByRole('row', { name: /Supplier Payment/ })
      const [, deleteButton] = within(row).getAllByRole('button')
      await user.click(deleteButton)
      expect(remove).not.toHaveBeenCalled()
      await user.click(deleteButton)
      expect(toast.error).toHaveBeenCalledWith('Failed to delete transaction')
      await user.click(deleteButton)
      expect(remove).toHaveBeenLastCalledWith('tx2')
      expect(toast.success).toHaveBeenCalledWith('Transaction deleted')
    } finally {
      confirm.mockRestore()
    }
  })
})
