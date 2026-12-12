import { useState } from 'react'
import { Pagination } from '../../components/Pagination'
import { Button } from '../../components/ui/button'
import { Empty, ErrorState, Loading, QueryState } from '../../components/ui/queryPrimitives'
import { useAuth } from '../../contexts/AuthContext'
import { useFinanceCashAccounts, useFinanceOpenings, useFinanceSubcategories, useRecap } from '../../hooks/api/useRecap'
import { useRecapFilters } from '../../hooks/finance/useRecapFilters'
import type { RecapRow } from '../../types/finance'
import { FinanceReportHeader } from './FinanceReportHeader'
import { RecapFilterBar } from './RecapFilters'
import { RecapForm } from './RecapForm'
import { RecapTable } from './RecapTable'

export default function RecapPage() {
  const { filters, updateFilter, scopes, cutoff, ready } = useRecapFilters()
  const { user } = useAuth()
  const [editor, setEditor] = useState<{ context: string; row?: RecapRow }>()
  const entity = filters.scope.startsWith('entity:') ? filters.scope.slice(7) : ''
  const brand = filters.scope.startsWith('brand:') ? filters.scope.slice(6) : ''
  const recap = useRecap({ ...filters, period: ready ? filters.period : '' })
  const cashAccounts = useFinanceCashAccounts(entity || undefined, ready)
  const subcategories = useFinanceSubcategories()
  const openings = useFinanceOpenings(entity)
  const accounts = (cashAccounts.data ?? []).filter(account => !brand || scopes.data?.entities.some(
    option => option.id === account.business_entity_id && option.brand_id === brand,
  ))
  const referenceQueries = [scopes, cashAccounts, subcategories, openings, ...(!filters.period ? [cutoff] : [])]
  const referenceError = referenceQueries.find(query => query.isError)
  const isLoading = referenceQueries.some(query => query.isLoading)
  const needsOpenings = openings.data?.has_openings === false || recap.error?.status === 409
  const scopeOptions = scopes.data
  const context = `${filters.scope}:${filters.period}`
  const canWrite = (user?.role === 'admin' || user?.role === 'finance') && openings.data?.has_openings
    && recap.data?.statuses.some(status => status.entity === entity && status.status === 'OPEN')

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Recap Transactions</h1>
        {canWrite && (
          <Button disabled={!accounts.some(account => account.is_active)} onClick={() => setEditor({ context })}>
            Add transaction
          </Button>
        )}
      </div>
      <FinanceReportHeader
        scope={filters.scope}
        scopes={scopes.data}
        period={filters.period}
        statuses={recap.data?.statuses ?? []}
        onScopeChange={value => { setEditor(undefined); updateFilter('scope', value) }}
        onPeriodChange={value => { setEditor(undefined); updateFilter('period', value) }}
      />
      {referenceError && <ErrorState error={referenceError.error} onRetry={referenceError.refetch} />}
      {isLoading && <Loading />}
      {!isLoading && !referenceError && ready && scopeOptions && (
        <>
          <RecapFilterBar
            filters={filters}
            accounts={accounts}
            subcategories={subcategories.data ?? []}
            onChange={updateFilter}
          />
          {needsOpenings ? <Empty message="Set up openings" /> : (
            <QueryState query={recap}>
              {listing => (
                <>
                  <RecapTable
                    listing={listing}
                    filters={filters}
                    accounts={accounts}
                    scopes={scopeOptions}
                    onEdit={canWrite ? row => setEditor({ context, row }) : undefined}
                  />
                  <Pagination
                    page={filters.page ?? 1}
                    totalPages={listing.next ? Math.ceil(listing.count / listing.results.length) : (filters.page ?? 1)}
                    onPageChange={page => updateFilter('page', String(page))}
                    isLoading={recap.isFetching}
                  />
                </>
              )}
            </QueryState>
          )}
        </>
      )}
      {canWrite && recap.data && editor?.context === context && (
        <RecapForm
          row={editor.row}
          period={recap.data.period}
          accounts={accounts}
          subcategories={subcategories.data ?? []}
          onClose={() => setEditor(undefined)}
        />
      )}
    </div>
  )
}
