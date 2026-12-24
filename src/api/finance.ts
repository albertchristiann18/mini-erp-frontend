import { http } from '../lib/http'
import type {
  AccountsPayable, AccountsReceivable, Expense, ExpenseCategory,
  DashboardKPIs, IncomeStatement, BalanceSheet, CashFlow, ExpenseSummary,
  FinanceCutoff, FinanceScopeOptions, RecapFilters, RecapListing,
  FinanceCashAccount, FinanceOpenings, FinanceOpeningsWrite, FinanceSubcategory, RecapRow, RecapWrite, PnlReportHeader,
  PnlIncomeStatement, PnlSalesExpenses, PnlPerformance, FinanceScope, CogsListing, FinancialPosition, FinancePeriodCloseCheck, FinancePeriodCloseWrite,
} from '../types/finance'
import type { PaginatedResponse } from '../types/inventory'
import type { HeldShopeeOrder, ShopeeIncomeHold, ShopeeUploadResult } from '../types/finance'

export const uploadShopeeFile = (kind: 'pesanan' | 'penghasilan' | 'saldo', channel: string, file: File) => {
  const form = new FormData()
  form.append('channel', channel)
  form.append('file', file)
  return http.post<ShopeeUploadResult>(`/finance/uploads/shopee/${kind}/`, form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
}

export const getHeldShopeeOrders = () => http.get<{ count: number; results: HeldShopeeOrder[] }>('/finance/held-orders/')
export const fixHeldShopeeOrders = (payload: { sku: string; product: string }) =>
  http.post<{ created: number; warnings?: string[] }>('/finance/held-orders/fix/', payload)
export const getShopeeIncomeHolds = () => http.get<ShopeeIncomeHold[]>('/finance/uploads/shopee/penghasilan/holds/')
export const resolveShopeeIncomeHold = (id: string, payload: { reason: string; category?: string }) =>
  http.post<{ id: string; resolved: boolean }>(`/finance/uploads/shopee/penghasilan/holds/${id}/resolve/`, payload)

export const getExpenses = (params?: Record<string, string | number>): Promise<PaginatedResponse<Expense>> =>
  http.get<PaginatedResponse<Expense>>('/expenses/', { params })

export const createExpense = (data: unknown): Promise<Expense> =>
  http.post<Expense>('/expenses/', data)

export const updateExpense = (id: string, data: unknown): Promise<Expense> =>
  http.patch<Expense>(`/expenses/${id}/`, data)

export const deleteExpense = (id: string): Promise<unknown> =>
  http.delete(`/expenses/${id}/`)

export const getExpenseCategories = (): Promise<PaginatedResponse<ExpenseCategory>> =>
  http.get<PaginatedResponse<ExpenseCategory>>('/expense-categories/')

export const getExpenseSummary = (params: { start_date: string; end_date: string; company_id: string }): Promise<ExpenseSummary[]> =>
  http.get<ExpenseSummary[]>('/expenses/summary/', { params })

export const getAccountsPayable = (params?: Record<string, string | number>): Promise<PaginatedResponse<AccountsPayable>> =>
  http.get<PaginatedResponse<AccountsPayable>>('/accounts-payable/', { params })

export const recordPayment = (id: string, data: { amount: number; payment_method: string; payment_date: string; note?: string }): Promise<unknown> =>
  http.post(`/accounts-payable/${id}/record-payment/`, data)

export const getAccountsReceivable = (params?: Record<string, string | number>): Promise<PaginatedResponse<AccountsReceivable>> =>
  http.get<PaginatedResponse<AccountsReceivable>>('/accounts-receivable/', { params })

export const settleReceivable = (id: string, data: { settled_amount: number }): Promise<unknown> =>
  http.post(`/accounts-receivable/${id}/settle/`, data)

export const getDashboardKPIs = (params: { company_id: string; start_date: string; end_date: string }): Promise<DashboardKPIs> =>
  http.get<DashboardKPIs>('/reports/dashboard/', { params })

export const getIncomeStatement = (params: { company_id: string; start_date: string; end_date: string }): Promise<IncomeStatement> =>
  http.get<IncomeStatement>('/reports/income-statement/', { params })

export const getBalanceSheet = (params: { company_id: string; as_of_date: string }): Promise<BalanceSheet> =>
  http.get<BalanceSheet>('/reports/balance-sheet/', { params })

export const getCashFlow = (params: { company_id: string; start_date: string; end_date: string }): Promise<CashFlow> =>
  http.get<CashFlow>('/reports/cash-flow/', { params })

export const getFinanceScopeOptions = () => http.get<FinanceScopeOptions>('/finance/scopes/')

export const getFinanceCutoff = () => http.get<FinanceCutoff>('/finance/cutoff/')

export const getFinancePeriodCloseCheck = (scope: FinanceScope, period: string) =>
  http.get<FinancePeriodCloseCheck>('/finance/periods/close-check/', { params: { scope, period } })

export const closeFinancePeriod = (payload: FinancePeriodCloseWrite) =>
  http.post<PnlReportHeader & { warnings: FinancePeriodCloseCheck['warnings'] }>('/finance/periods/close/', payload)

export const reopenFinancePeriod = (payload: { entity: string; period: string }) =>
  http.post<void>('/finance/periods/reopen/', payload)

export const getPnlIncomeStatement = (scope: FinanceScope, period: string) =>
  http.get<PnlIncomeStatement>('/finance/reports/income-statement/', { params: { scope, period } })

export const getPnlSalesExpenses = (scope: FinanceScope, period: string) =>
  http.get<PnlSalesExpenses>('/finance/reports/sales-expenses/', { params: { scope, period } })

export const getFinancialPosition = (scope: FinanceScope, period: string) =>
  http.get<FinancialPosition>('/finance/reports/financial-position/', { params: { scope, period } })

export const getPnlPerformance = (scope: FinanceScope, from: string, to: string) =>
  http.get<PnlPerformance>('/finance/reports/pnl-performance/', { params: { scope, from, to } })

export const getCogsRegister = (kind: 'sales' | 'endorse', params: Record<string, string>) =>
  http.get<CogsListing>(`/finance/cogs-${kind}/`, { params })

export const getRecap = (params: RecapFilters) => http.get<RecapListing>('/finance/recap/', { params })

async function listFinanceOptions<T>(path: string, params?: Record<string, string | undefined>) {
  const results: T[] = []
  for (let page = 1; ; page += 1) {
    const response = await http.get<PaginatedResponse<T>>(path, { params: { ...params, page } })
    results.push(...response.results)
    if (!response.next) return results
  }
}

export const getFinanceCashAccounts = (entity?: string) =>
  listFinanceOptions<FinanceCashAccount>('/finance/cash-accounts/', { entity })

export const getFinanceSubcategories = () =>
  listFinanceOptions<FinanceSubcategory>('/finance/subcategories/')

export const getFinanceOpenings = (entity: string) =>
  http.get<FinanceOpenings>('/finance/openings/', { params: { entity } })

export const saveFinanceOpenings = (data: FinanceOpeningsWrite) => {
  if ('fresh_start' in data) return http.post<FinanceOpenings>('/finance/openings/', data)
  const form = new FormData()
  form.append('entity', data.entity)
  form.append('period', data.period)
  form.append('file', data.file)
  if (data.cash_account) form.append('cash_account', data.cash_account)
  return http.post<FinanceOpenings>('/finance/openings/upload/', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
}

export const createRecap = (payload: RecapWrite) => http.post<RecapRow>('/finance/recap/', payload)

export const updateRecap = (id: string, payload: Partial<RecapWrite>) =>
  http.patch<RecapRow>(`/finance/recap/${id}/`, payload)

export const createFinanceSubcategory = (payload: Pick<FinanceSubcategory, 'category' | 'name'>) =>
  http.post<FinanceSubcategory>('/finance/subcategories/', payload)
