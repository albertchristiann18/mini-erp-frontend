import { act, renderHook, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import type { PropsWithChildren } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { AuthContext } from '../../../contexts/AuthContext'
import {
  useAccountsPayable, useAccountsReceivable, useBalanceSheet, useCashFlow, useCashTransactions,
  useCreateCashTransaction, useCreateExpense, useDashboardKPIs, useDeleteCashTransaction,
  useDeleteExpense, useExpenseCategories, useExpenses, useIncomeStatement, useRecordPayment,
  useSettleReceivable, useUpdateCashTransaction, useUpdateExpense,
} from '../../../hooks/api/useFinance'
import { apiBaseUrl, createQueryWrapper, registerApiServer } from '../../../test/apiHookTestUtils'
import { server } from '../../../test/mswServer'
import type { CashTransactionCreate } from '../../../types/finance'

registerApiServer()

function createFinanceWrapper() {
  const QueryWrapper = createQueryWrapper()
  const auth = {
    user: {
      id: 1, username: 'accountant', email: 'accountant@example.test', is_staff: true,
      company_id: 'company-finance', company_name: 'Example', role: 'accountant',
    },
    tokens: null,
    isLoading: false,
    login: vi.fn(),
    logout: vi.fn(),
    refreshUser: vi.fn(),
  }
  return function FinanceWrapper({ children }: PropsWithChildren) {
    return <AuthContext.Provider value={auth}><QueryWrapper>{children}</QueryWrapper></AuthContext.Provider>
  }
}

const startDate = '2026-02-01'
const endDate = '2026-02-28'

describe('finance API hooks', () => {
  it.each([
    { path: '/reports/dashboard/', useReport: useDashboardKPIs, response: { total_revenue: 12000 } },
    { path: '/reports/income-statement/', useReport: useIncomeStatement, response: { net_profit: 3000 } },
    { path: '/reports/cash-flow/', useReport: useCashFlow, response: { net_cash_flow: -1500 } },
  ])('loads the active company and selected date range for $path', async ({ path, useReport, response }) => {
    let params: URLSearchParams | undefined
    server.use(http.get(`${apiBaseUrl}${path}`, ({ request }) => {
      params = new URL(request.url).searchParams
      return HttpResponse.json(response)
    }))

    const { result, rerender } = renderHook(({ end }: { end: string }) => useReport(startDate, end), {
      initialProps: { end: '' }, wrapper: createFinanceWrapper(),
    })
    expect(result.current.fetchStatus).toBe('idle')

    rerender({ end: endDate })
    await waitFor(() => expect(result.current.data).toEqual(response))
    expect(params?.get('company_id')).toBe('company-finance')
    expect(params?.get('start_date')).toBe(startDate)
    expect(params?.get('end_date')).toBe(endDate)
  })

  it('requests a balance sheet as of the chosen date and exposes a report failure', async () => {
    let params: URLSearchParams | undefined
    server.use(http.get(`${apiBaseUrl}/reports/balance-sheet/`, ({ request }) => {
      params = new URL(request.url).searchParams
      return HttpResponse.json({ detail: 'Balance sheet unavailable.' }, { status: 503 })
    }))

    const { result } = renderHook(() => useBalanceSheet(endDate), { wrapper: createFinanceWrapper() })
    await waitFor(() => expect(result.current.error).toEqual({ status: 503, message: 'Balance sheet unavailable.' }))
    expect(params?.get('company_id')).toBe('company-finance')
    expect(params?.get('as_of_date')).toBe(endDate)
  })

  it('reloads the current expense filters after recording an expense', async () => {
    const expense = { id: 'expense-1', amount: 350, description: 'Packaging', category: 'category-1' }
    let expenses: typeof expense[] = []
    let params: URLSearchParams | undefined
    let body: unknown
    server.use(
      http.get(`${apiBaseUrl}/expenses/`, ({ request }) => {
        params = new URL(request.url).searchParams
        return HttpResponse.json({ count: expenses.length, next: null, previous: null, results: expenses })
      }),
      http.post(`${apiBaseUrl}/expenses/`, async ({ request }) => {
        body = await request.json()
        expenses = [expense]
        return HttpResponse.json(expense, { status: 201 })
      }),
    )

    const { result } = renderHook(() => ({
      list: useExpenses({ category: 'category-1', page_size: 10 }), create: useCreateExpense(),
    }), { wrapper: createFinanceWrapper() })
    await waitFor(() => expect(result.current.list.data?.results).toEqual([]))

    await act(async () => {
      await expect(result.current.create.mutateAsync({ amount: 350, description: 'Packaging', category: 'category-1' })).resolves.toEqual(expense)
    })
    expect(body).toEqual({ amount: 350, description: 'Packaging', category: 'category-1' })
    await waitFor(() => expect(result.current.list.data?.results).toEqual([expense]))
    expect(params?.get('company_id')).toBe('company-finance')
    expect(params?.get('category')).toBe('category-1')
    expect(params?.get('page_size')).toBe('10')
  })

  it('reloads the requested accounts payable page after a partial payment', async () => {
    let remaining = 1000
    let params: URLSearchParams | undefined
    let body: unknown
    server.use(
      http.get(`${apiBaseUrl}/accounts-payable/`, ({ request }) => {
        params = new URL(request.url).searchParams
        return HttpResponse.json({
          count: 21, next: null, previous: '?page=1',
          results: [{ id: 'payable-1', remaining_amount: remaining }],
        })
      }),
      http.post(`${apiBaseUrl}/accounts-payable/payable-1/record-payment/`, async ({ request }) => {
        body = await request.json()
        remaining = 600
        return HttpResponse.json({ remaining_amount: 600 })
      }),
    )

    const { result } = renderHook(() => ({
      list: useAccountsPayable(2), pay: useRecordPayment(),
    }), { wrapper: createFinanceWrapper() })
    await waitFor(() => expect(result.current.list.data?.results[0]?.remaining_amount).toBe(1000))

    await act(async () => {
      await expect(result.current.pay.mutateAsync({
        id: 'payable-1', data: { amount: 400, payment_method: 'TRANSFER', payment_date: endDate },
      })).resolves.toEqual({ remaining_amount: 600 })
    })
    expect(body).toEqual({ amount: 400, payment_method: 'TRANSFER', payment_date: endDate })
    await waitFor(() => expect(result.current.list.data?.results[0]?.remaining_amount).toBe(600))
    expect(params?.get('company_id')).toBe('company-finance')
    expect(params?.get('page')).toBe('2')
    expect(params?.get('page_size')).toBe('20')
  })

  it('keeps the receivable pending and exposes the reason an excessive settlement failed', async () => {
    const receivable = { id: 'receivable-1', expected_amount: 1000, settled_amount: 0, status: 'PENDING' }
    let body: unknown
    server.use(
      http.get(`${apiBaseUrl}/accounts-receivable/`, () =>
        HttpResponse.json({ count: 1, next: null, previous: null, results: [receivable] })),
      http.post(`${apiBaseUrl}/accounts-receivable/receivable-1/settle/`, async ({ request }) => {
        body = await request.json()
        return HttpResponse.json({ settled_amount: ['Amount exceeds the outstanding balance.'] }, { status: 400 })
      }),
    )

    const { result } = renderHook(() => ({
      list: useAccountsReceivable(), settle: useSettleReceivable(),
    }), { wrapper: createFinanceWrapper() })
    await waitFor(() => expect(result.current.list.data?.results).toEqual([receivable]))

    await act(async () => {
      await expect(result.current.settle.mutateAsync({
        id: 'receivable-1', data: { settled_amount: 1001 },
      })).rejects.toMatchObject({
        status: 400, fieldErrors: { settled_amount: 'Amount exceeds the outstanding balance.' },
      })
    })
    expect(body).toEqual({ settled_amount: 1001 })
    expect(result.current.list.data?.results).toEqual([receivable])
  })

  it('loads filtered cash transactions with the larger default page size', async () => {
    const transaction = { id: 'transaction-1', transaction_type: 'INFLOW', amount: 1600 }
    let params: URLSearchParams | undefined
    server.use(http.get(`${apiBaseUrl}/cash-transactions/`, ({ request }) => {
      params = new URL(request.url).searchParams
      return HttpResponse.json({ count: 1, next: null, previous: null, results: [transaction] })
    }))

    const { result } = renderHook(() => useCashTransactions({ transaction_type: 'INFLOW' }), {
      wrapper: createFinanceWrapper(),
    })
    await waitFor(() => expect(result.current.data?.results).toEqual([transaction]))
    expect(params?.get('page_size')).toBe('200')
    expect(params?.get('transaction_type')).toBe('INFLOW')
  })

  it('refreshes the cash transaction list after recording, correcting and deleting a transaction', async () => {
    const payload: CashTransactionCreate = {
      transaction_date: endDate, description: 'Customer deposit', amount: 1600,
      transaction_type: 'INFLOW', category: 'OTHER_INCOME',
    }
    const transaction = { id: 'tx-1', ...payload }
    const corrected = { ...transaction, amount: 1500 }
    let transactions: typeof transaction[] = []
    let created: unknown
    let updated: unknown
    server.use(
      http.get(`${apiBaseUrl}/cash-transactions/`, () => HttpResponse.json({
        count: transactions.length, next: null, previous: null, results: transactions,
      })),
      http.post(`${apiBaseUrl}/cash-transactions/`, async ({ request }) => {
        created = await request.json()
        transactions = [transaction]
        return HttpResponse.json(transaction, { status: 201 })
      }),
      http.patch(`${apiBaseUrl}/cash-transactions/tx-1/`, async ({ request }) => {
        updated = await request.json()
        transactions = [corrected]
        return HttpResponse.json(corrected)
      }),
      http.delete(`${apiBaseUrl}/cash-transactions/tx-1/`, () => {
        transactions = []
        return new HttpResponse(null, { status: 204 })
      }),
    )

    const { result } = renderHook(() => ({
      list: useCashTransactions({ transaction_type: 'INFLOW' }),
      create: useCreateCashTransaction(),
      update: useUpdateCashTransaction(),
      remove: useDeleteCashTransaction(),
    }), { wrapper: createQueryWrapper() })
    await waitFor(() => expect(result.current.list.data?.results).toEqual([]))

    await act(async () => {
      await expect(result.current.create.mutateAsync(payload)).resolves.toEqual(transaction)
    })
    expect(created).toEqual(payload)
    await waitFor(() => expect(result.current.list.data?.results).toEqual([transaction]))

    await act(async () => {
      await expect(result.current.update.mutateAsync({ id: 'tx-1', data: { amount: 1500 } })).resolves.toEqual(corrected)
    })
    expect(updated).toEqual({ amount: 1500 })
    await waitFor(() => expect(result.current.list.data?.results).toEqual([corrected]))

    await act(async () => { await result.current.remove.mutateAsync('tx-1') })
    await waitFor(() => expect(result.current.list.data?.results).toEqual([]))
  })

  it('loads the expense categories and refreshes expenses after changing and removing an expense', async () => {
    const category = { id: 'category-1', name: 'Supplies' }
    const expense = { id: 'expense-1', description: 'Packaging', amount: 350, category: category.id }
    const corrected = { ...expense, amount: 425 }
    let expenses = [expense]
    let updated: unknown
    server.use(
      http.get(`${apiBaseUrl}/expense-categories/`, () => HttpResponse.json({
        count: 1, next: null, previous: null, results: [category],
      })),
      http.get(`${apiBaseUrl}/expenses/`, () => HttpResponse.json({
        count: expenses.length, next: null, previous: null, results: expenses,
      })),
      http.patch(`${apiBaseUrl}/expenses/expense-1/`, async ({ request }) => {
        updated = await request.json()
        expenses = [corrected]
        return HttpResponse.json(corrected)
      }),
      http.delete(`${apiBaseUrl}/expenses/expense-1/`, () => {
        expenses = []
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const { result } = renderHook(() => ({
      categories: useExpenseCategories(), list: useExpenses({ category: 'category-1' }),
      update: useUpdateExpense(), remove: useDeleteExpense(),
    }), { wrapper: createFinanceWrapper() })
    await waitFor(() => {
      expect(result.current.categories.data?.results).toEqual([category])
      expect(result.current.list.data?.results).toEqual([expense])
    })

    await act(async () => {
      await expect(result.current.update.mutateAsync({ id: 'expense-1', data: { amount: 425 } })).resolves.toEqual(corrected)
    })
    expect(updated).toEqual({ amount: 425 })
    await waitFor(() => expect(result.current.list.data?.results).toEqual([corrected]))

    await act(async () => { await result.current.remove.mutateAsync('expense-1') })
    await waitFor(() => expect(result.current.list.data?.results).toEqual([]))
  })
})
