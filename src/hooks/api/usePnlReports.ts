import { useQuery } from '@tanstack/react-query'
import { getPnlIncomeStatement, getPnlSalesExpenses } from '../../api/finance'
import { getAllMarketplaceConnections } from '../../api/marketplace'
import { useAuth } from '../../contexts/AuthContext'
import type { ApiError } from '../../lib/errors'
import { pnlChannelKeys, pnlReportKeys } from '../../lib/financeKeys'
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

export function usePnlChannels(enabled: boolean) {
  const company = useAuth().user?.company_id
  return useQuery<MarketplaceConnection[], ApiError>({
    queryKey: pnlChannelKeys.list({ company }), queryFn: getAllMarketplaceConnections, enabled: !!company && enabled,
  })
}
