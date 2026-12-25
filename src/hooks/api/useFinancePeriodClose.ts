import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { closeFinancePeriod, getFinancePeriodCloseCheck, getFinancePeriodHistory, reopenFinancePeriod, uploadShopeeFile } from '../../api/finance'
import { useAuth } from '../../contexts/AuthContext'
import type { ApiError } from '../../lib/errors'
import { cogsRegisterKeys, financePeriodCloseKeys, pnlReportKeys, recapKeys } from '../../lib/financeKeys'
import type { FinancePeriodCloseCheck, FinancePeriodHistory, FinancePeriodReopenWrite, FinanceScope } from '../../types/finance'

export function useFinancePeriodCloseCheck(scope: FinanceScope, period: string) {
  const company = useAuth().user?.company_id
  return useQuery<FinancePeriodCloseCheck, ApiError>({
    queryKey: financePeriodCloseKeys.list({ company, scope, period }),
    queryFn: () => getFinancePeriodCloseCheck(scope, period),
    enabled: !!company && !!period,
    staleTime: 0,
  })
}

export function useFinancePeriodHistory(scope: FinanceScope, period: string) {
  const company = useAuth().user?.company_id
  return useQuery<FinancePeriodHistory, ApiError>({
    queryKey: financePeriodCloseKeys.list({ company, scope, period, view: 'history' }),
    queryFn: () => getFinancePeriodHistory(scope, period),
    enabled: !!company && !!period,
    staleTime: 0,
  })
}

export function useUploadShopeeSaldo() {
  return useMutation<unknown, ApiError, { channel: string; file: File }>({
    mutationFn: ({ channel, file }) => uploadShopeeFile('saldo', channel, file),
  })
}

function useInvalidateFinancePeriods() {
  const queryClient = useQueryClient()
  return () => Promise.all([recapKeys, pnlReportKeys, cogsRegisterKeys, financePeriodCloseKeys].map(keys =>
    queryClient.invalidateQueries({ queryKey: keys.all() })))
}

export function useCloseFinancePeriod() {
  const invalidate = useInvalidateFinancePeriods()
  return useMutation({
    mutationFn: closeFinancePeriod,
    onSuccess: invalidate,
  })
}

export function useReopenFinancePeriod() {
  const invalidate = useInvalidateFinancePeriods()
  return useMutation<void, ApiError, FinancePeriodReopenWrite>({
    mutationFn: reopenFinancePeriod,
    onSuccess: invalidate,
  })
}
