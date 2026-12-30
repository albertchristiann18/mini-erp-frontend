import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  createFinanceSubcategory, createRecap, deleteRecap, getFinanceCashAccounts, getFinanceCutoff,
  getFinanceOpenings, getFinanceScopeOptions, getFinanceSubcategories, getIntercompanyBalance, getRecap, saveFinanceOpenings, updateRecap,
} from '../../api/finance'
import { useAuth } from '../../contexts/AuthContext'
import type { ApiError } from '../../lib/errors'
import {
  financeCashAccountKeys, financeCutoffKeys, financeOpeningKeys, financeScopeKeys,
  financeSubcategoryKeys, intercompanyBalanceKeys, recapKeys,
} from '../../lib/financeKeys'
import type {
  FinanceCashAccount, FinanceCutoff, FinanceOpenings, FinanceOpeningsWrite, FinanceScopeOptions,
  FinanceSubcategory, IntercompanyBalance, RecapFilters, RecapListing, RecapWrite,
} from '../../types/finance'

export const useFinanceScopeOptions = () => {
  const company = useAuth().user?.company_id
  return useQuery<FinanceScopeOptions, ApiError>({
    queryKey: financeScopeKeys.list({ company }),
    queryFn: getFinanceScopeOptions,
    enabled: !!company,
  })
}

export const useFinanceCutoff = (enabled: boolean) => {
  const company = useAuth().user?.company_id
  return useQuery<FinanceCutoff, ApiError>({
    queryKey: financeCutoffKeys.list({ company }),
    queryFn: getFinanceCutoff,
    enabled: !!company && enabled,
  })
}

export const useRecap = (filters: RecapFilters) => {
  const company = useAuth().user?.company_id
  return useQuery<RecapListing, ApiError>({
    queryKey: recapKeys.list({ company, ...filters }),
    queryFn: () => getRecap(filters),
    enabled: !!company && !!filters.period,
    staleTime: 0,
  })
}

export const useFinanceCashAccounts = (entity: string | undefined, ready: boolean) => {
  const company = useAuth().user?.company_id
  return useQuery<FinanceCashAccount[], ApiError>({
    queryKey: financeCashAccountKeys.list({ company, entity }),
    queryFn: () => getFinanceCashAccounts(entity),
    enabled: !!company && ready,
  })
}

export const useIntercompanyBalance = (params: Parameters<typeof getIntercompanyBalance>[0], enabled: boolean) => {
  const company = useAuth().user?.company_id
  return useQuery<IntercompanyBalance, ApiError>({
    queryKey: intercompanyBalanceKeys.list({ company, ...params }),
    queryFn: () => getIntercompanyBalance(params),
    enabled: !!company && enabled,
    staleTime: 0,
  })
}

export const useFinanceSubcategories = () => {
  const company = useAuth().user?.company_id
  return useQuery<FinanceSubcategory[], ApiError>({
    queryKey: financeSubcategoryKeys.list({ company }),
    queryFn: getFinanceSubcategories,
    enabled: !!company,
    staleTime: 1000 * 60 * 10,
  })
}

export const useFinanceOpenings = (entity: string) => {
  const company = useAuth().user?.company_id
  return useQuery<FinanceOpenings, ApiError>({
    queryKey: financeOpeningKeys.detail(`${company}:${entity}`),
    queryFn: () => getFinanceOpenings(entity),
    enabled: !!company && !!entity,
  })
}

export const useSaveFinanceOpenings = () => {
  const company = useAuth().user?.company_id
  const qc = useQueryClient()
  return useMutation<FinanceOpenings, ApiError, FinanceOpeningsWrite>({
    mutationFn: saveFinanceOpenings,
    onSuccess: async (data, { entity }) => {
      const queryKey = financeOpeningKeys.detail(`${company}:${entity}`)
      await qc.cancelQueries({ queryKey, exact: true })
      qc.setQueryData(queryKey, data)
      return qc.invalidateQueries({ queryKey: recapKeys.lists() })
    },
  })
}

export const useSaveRecap = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, payload }: { id?: string; payload: RecapWrite }) => {
      if (!id) return createRecap(payload)
      if (payload.category !== 'TRANSFER') return updateRecap(id, payload)
      const { amount, occurred_at, label } = payload
      return updateRecap(id, { amount, occurred_at, label })
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: recapKeys.lists() }),
    // Stale after a save or a refused pay back; not returned, so the dialog never waits for it.
    onSettled: () => { void qc.invalidateQueries({ queryKey: intercompanyBalanceKeys.lists() }) },
  })
}

export const useDeleteRecap = () => {
  const qc = useQueryClient()
  return useMutation<void, ApiError, string>({
    mutationFn: deleteRecap,
    // Not returned: the page being shown may no longer exist, and the dialog must not wait for it.
    onSuccess: () => { void qc.invalidateQueries({ queryKey: recapKeys.lists() }) },
    onSettled: () => { void qc.invalidateQueries({ queryKey: intercompanyBalanceKeys.lists() }) },
  })
}

export const useCreateFinanceSubcategory = () => {
  const qc = useQueryClient()
  return useMutation<FinanceSubcategory, ApiError, Pick<FinanceSubcategory, 'category' | 'name'>>({
    mutationFn: createFinanceSubcategory,
    onSuccess: () => qc.invalidateQueries({ queryKey: financeSubcategoryKeys.lists() }),
  })
}
