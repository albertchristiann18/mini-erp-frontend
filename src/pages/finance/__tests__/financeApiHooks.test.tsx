import { act, renderHook, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import type { PropsWithChildren } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { AuthContext } from '../../../contexts/AuthContext'
import {
  useAccountsPayable, useAccountsReceivable, useCreateExpense,
  useDeleteExpense, useExpenseCategories, useExpenses, useRecordPayment,
  useSettleReceivable, useUpdateExpense,
} from '../../../hooks/api/useFinance'
import { useFinancePeriodCloseCheck } from '../../../hooks/api/useFinancePeriodClose'
import { useFinancialPosition } from '../../../hooks/api/usePnlReports'
import { useRecap } from '../../../hooks/api/useRecap'
import { apiBaseUrl, createQueryWrapper, registerApiServer } from '../../../test/apiHookTestUtils'
import { server } from '../../../test/mswServer'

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

const endDate = '2026-02-28'
const payment = {
  amount: 400, payment_method: 'TRANSFER' as const, payment_date: endDate,
  cash_account_id: 'bank-1', occurred_at: `${endDate}T00:00:00+07:00`, request_id: 'request-1',
}

describe('finance API hooks', () => {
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
        id: 'payable-1', data: payment,
      })).resolves.toEqual({ remaining_amount: 600 })
    })
    expect(body).toEqual(payment)
    await waitFor(() => expect(result.current.list.data?.results[0]?.remaining_amount).toBe(600))
    expect(params?.get('company_id')).toBe('company-finance')
    expect(params?.get('page')).toBe('2')
    expect(params?.get('page_size')).toBe('20')
  })

  it('reloads the accounts payable page when the payment reply is an error', async () => {
    let remaining = 1000
    server.use(
      http.get(`${apiBaseUrl}/accounts-payable/`, () => HttpResponse.json({
        count: 1, next: null, previous: null,
        results: [{ id: 'payable-1', remaining_amount: remaining }],
      })),
      http.post(`${apiBaseUrl}/accounts-payable/payable-1/record-payment/`, () => {
        remaining = 600
        return HttpResponse.json({ detail: 'Server error' }, { status: 500 })
      }),
    )

    const { result } = renderHook(() => ({
      list: useAccountsPayable(), pay: useRecordPayment(),
    }), { wrapper: createFinanceWrapper() })
    await waitFor(() => expect(result.current.list.data?.results[0]?.remaining_amount).toBe(1000))

    await act(async () => {
      await expect(result.current.pay.mutateAsync({
        id: 'payable-1', data: payment,
      })).rejects.toMatchObject({ status: 500 })
    })
    await waitFor(() => expect(result.current.list.data?.results[0]?.remaining_amount).toBe(600))
  })

  it('reloads the recap, P&L report and period close after a payment', async () => {
    const reads = { recap: 0, report: 0, close: 0 }
    const count = (path: string, key: keyof typeof reads) =>
      http.get(`${apiBaseUrl}/finance/${path}/`, () => { reads[key] += 1; return HttpResponse.json({}) })
    server.use(
      count('recap', 'recap'),
      count('reports/financial-position', 'report'),
      count('periods/close-check', 'close'),
      http.post(`${apiBaseUrl}/accounts-payable/payable-1/record-payment/`, () => HttpResponse.json({})),
    )
    const { result } = renderHook(() => {
      useRecap({ scope: 'entity:e1', period: '2026-02' })
      useFinancialPosition('entity:e1', '2026-02', true)
      useFinancePeriodCloseCheck('entity:e1', '2026-02')
      return useRecordPayment()
    }, { wrapper: createFinanceWrapper() })
    await waitFor(() => expect(reads).toEqual({ recap: 1, report: 1, close: 1 }))

    await act(async () => { await result.current.mutateAsync({ id: 'payable-1', data: payment }) })

    await waitFor(() => expect(reads).toEqual({ recap: 2, report: 2, close: 2 }))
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
