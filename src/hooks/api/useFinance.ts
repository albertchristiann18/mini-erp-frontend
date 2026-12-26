import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  getExpenses, createExpense, updateExpense, deleteExpense,
  getExpenseCategories,
  getAccountsPayable, recordPayment,
  getAccountsReceivable, settleReceivable,
  getDashboardKPIs,
} from '../../api/finance'
import { useAuth } from '../../contexts/AuthContext'
import {
  expenseKeys,
  expenseCategoryKeys,
  accountsPayableKeys,
  accountsReceivableKeys,
  dashboardKpiKeys,
  recapKeys,
  pnlReportKeys,
  financePeriodCloseKeys,
} from '../../lib/financeKeys'
import type { ApiError } from '../../lib/errors'
import type { DashboardKPIs } from '../../types/finance'

const DEFAULT_COMPANY = import.meta.env.VITE_DEFAULT_COMPANY_ID || ''

// staleTime tiers
const STALE_REFERENCE = 1000 * 60 * 10  // 10 min — expense categories (reference data)
const STALE_VOLATILE = 0                  // always fresh — report aggregates

export const useExpenses = (params: Record<string, string | number> = {}) => {
  const { user } = useAuth()
  const companyId = user?.company_id || DEFAULT_COMPANY
  return useQuery({
    queryKey: expenseKeys.list({ company_id: companyId, ...params }),
    queryFn: () => getExpenses({ company_id: companyId, page_size: 20, ...params }),
    enabled: !!companyId,
  })
}

export const useCreateExpense = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (data: unknown) => createExpense(data),
    onSuccess: () => qc.invalidateQueries({ queryKey: expenseKeys.lists() }),
  })
}

export const useUpdateExpense = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: unknown }) => updateExpense(id, data),
    onSuccess: () => qc.invalidateQueries({ queryKey: expenseKeys.lists() }),
  })
}

export const useDeleteExpense = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deleteExpense(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: expenseKeys.lists() }),
  })
}

export const useExpenseCategories = () =>
  useQuery({
    queryKey: expenseCategoryKeys.all(),
    queryFn: () => getExpenseCategories(),
    staleTime: STALE_REFERENCE,
  })

export const useAccountsPayable = (page = 1) => {
  const { user } = useAuth()
  const companyId = user?.company_id || DEFAULT_COMPANY
  return useQuery({
    queryKey: accountsPayableKeys.list({ company_id: companyId, page }),
    queryFn: () => getAccountsPayable({ company_id: companyId, page, page_size: 20 }),
    enabled: !!companyId,
  })
}

export const useRecordPayment = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Parameters<typeof recordPayment>[1] }) =>
      recordPayment(id, data),
    // The payment lowers a cash account, so every view that shows cash is stale too.
    // Also on failure: the server may have saved the payment although the reply failed.
    onSettled: () => Promise.all([accountsPayableKeys, recapKeys, pnlReportKeys, financePeriodCloseKeys].map(keys =>
      qc.invalidateQueries({ queryKey: keys.lists() }))),
  })
}

export const useAccountsReceivable = (page = 1) => {
  const { user } = useAuth()
  const companyId = user?.company_id || DEFAULT_COMPANY
  return useQuery({
    queryKey: accountsReceivableKeys.list({ company_id: companyId, page }),
    queryFn: () => getAccountsReceivable({ company_id: companyId, page, page_size: 20 }),
    enabled: !!companyId,
  })
}

export const useSettleReceivable = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: { settled_amount: number } }) =>
      settleReceivable(id, data),
    onSuccess: () => qc.invalidateQueries({ queryKey: accountsReceivableKeys.lists() }),
  })
}

export const useDashboardKPIs = (startDate: string, endDate: string) => {
  const company = useAuth().user?.company_id
  return useQuery<DashboardKPIs, ApiError>({
    queryKey: dashboardKpiKeys.list({ company, startDate, endDate }),
    queryFn: () => getDashboardKPIs({ start_date: startDate, end_date: endDate }),
    enabled: !!startDate && !!endDate && !!company,
    staleTime: STALE_VOLATILE,
  })
}
