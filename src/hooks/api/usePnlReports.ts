import { useQuery } from '@tanstack/react-query'
import { getCogsRegister, getFinancialPosition, getPnlIncomeStatement, getPnlPerformance, getPnlSalesExpenses } from '../../api/finance'
import { getAllMarketplaceConnections } from '../../api/marketplace'
import { useAuth } from '../../contexts/AuthContext'
import type { ApiError } from '../../lib/errors'
import { cogsRegisterKeys, pnlChannelKeys, pnlReportKeys } from '../../lib/financeKeys'
import type { FinanceScope } from '../../types/finance'
import type { MarketplaceConnection } from '../../types/marketplace'

export function usePnlReport(section: 'income-statement' | 'sales-expenses', scope: FinanceScope, period: string, enabled: boolean) {
  const company = useAuth().user?.company_id
  return useQuery<Awaited<ReturnType<typeof getPnlIncomeStatement>> | Awaited<ReturnType<typeof getPnlSalesExpenses>>, ApiError>({
    queryKey: pnlReportKeys.list({ company, scope, period, report: section }),
    queryFn: () => section === 'income-statement' ? getPnlIncomeStatement(scope, period) : getPnlSalesExpenses(scope, period),
    enabled: !!company && !!period && enabled, staleTime: 0,
  })
}

export function useFinancialPosition(scope: FinanceScope, period: string, enabled: boolean) {
  const company = useAuth().user?.company_id
  return useQuery<Awaited<ReturnType<typeof getFinancialPosition>>, ApiError>({
    queryKey: pnlReportKeys.list({ company, scope, period, report: 'financial-position' }),
    queryFn: () => getFinancialPosition(scope, period),
    enabled: !!company && !!period && enabled, staleTime: 0,
  })
}

export function usePnlPerformance(scope: FinanceScope, from: string, to: string, enabled: boolean) {
  const company = useAuth().user?.company_id
  return useQuery<Awaited<ReturnType<typeof getPnlPerformance>>, ApiError>({
    queryKey: pnlReportKeys.list({ company, scope, from, to, report: 'pnl-performance' }),
    queryFn: () => getPnlPerformance(scope, from, to),
    enabled: !!company && enabled, staleTime: 0,
  })
}

export function usePnlChannels(enabled: boolean) {
  const company = useAuth().user?.company_id
  return useQuery<MarketplaceConnection[], ApiError>({
    queryKey: pnlChannelKeys.list({ company }), queryFn: getAllMarketplaceConnections, enabled: !!company && enabled,
  })
}

export function useCogsRegister(kind: 'sales' | 'endorse', params: Record<string, string>, enabled: boolean) {
  const company = useAuth().user?.company_id
  return useQuery<Awaited<ReturnType<typeof getCogsRegister>>, ApiError>({ queryKey: cogsRegisterKeys.list({ company, kind, ...params }), queryFn: () => getCogsRegister(kind, params), enabled: !!company && enabled, staleTime: 0 })
}
