import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Pagination } from '../../components/Pagination'
import { Button } from '../../components/ui/button'
import { ErrorState, Loading, QueryState } from '../../components/ui/queryPrimitives'
import { useAuth } from '../../contexts/AuthContext'
import { useFinanceCashAccounts, useFinanceOpenings, useFinanceSubcategories, useRecap } from '../../hooks/api/useRecap'
import { useHeldShopeeOrders } from '../../hooks/api/useShopeeUploads'
import { useRecapFilters } from '../../hooks/finance/useRecapFilters'
import type { RecapRow } from '../../types/finance'
import { FinanceReportHeader } from './FinanceReportHeader'
import { OpeningsPrompt } from './OpeningsPrompt'
import { RecapDeleteDialog } from './RecapDeleteDialog'
import { RecapFilterBar } from './RecapFilters'
import { RecapForm } from './RecapForm'
import { RecapTable } from './RecapTable'

export default function RecapPage() {
  const { filters, updateFilter, scopes, cutoff, registerReady: ready } = useRecapFilters()
  const { user } = useAuth()
  const canUpload = user?.role === 'admin' || user?.role === 'finance'
  const held = useHeldShopeeOrders(canUpload)
  const [editor, setEditor] = useState<{ context: string; row?: RecapRow }>()
  const [deleting, setDeleting] = useState<{ context: string; row: RecapRow }>()
  const entity = filters.scope.startsWith('entity:') ? filters.scope.slice(7) : ''
  const brand = filters.scope.startsWith('brand:') ? filters.scope.slice(6) : ''
  const cashAccounts = useFinanceCashAccounts(entity || undefined, ready)
  const subcategories = useFinanceSubcategories()
  const openings = useFinanceOpenings(entity)
  const accounts = (cashAccounts.data ?? []).filter(account => !brand || scopes.data?.entities.some(
    option => option.id === account.business_entity_id && option.brand_id === brand,
  ))
  const filteredAccounts = accounts.filter(account => !filters.entity || account.business_entity_id === filters.entity)
  const accountReady = !filters.entity || !filters.account || !!cashAccounts.data
  const account = filters.entity && filters.account && cashAccounts.data && !filteredAccounts.some(option => option.id === filters.account)
    ? undefined : filters.account
  const effectiveFilters = { ...filters, account }
  const recap = useRecap({ ...effectiveFilters, period: ready && accountReady ? filters.period : '' })
  const referenceQueries = [scopes, cashAccounts, subcategories, openings, ...(!filters.period ? [cutoff] : [])]
  const referenceError = referenceQueries.find(query => query.isError)
  const isLoading = referenceQueries.some(query => query.isLoading)
  const needsOpenings = openings.data?.has_openings === false || recap.error?.status === 409
  const setupEntity = entity || filters.entity || accounts.find(option => option.id === account)?.business_entity_id
  const scopeOptions = scopes.data
  const context = `${filters.scope}:${filters.period}`
  const canWrite = (user?.role === 'admin' || user?.role === 'finance') && openings.data?.has_openings
    && recap.data?.statuses.some(status => status.entity === entity && status.status === 'OPEN')

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Recap Transactions</h1>
        {canUpload && <Button asChild variant="outline"><Link to="/finance/shopee-uploads">Shopee uploads</Link></Button>}
        {canWrite && (
          <Button disabled={!accounts.some(account => account.is_active)} onClick={() => setEditor({ context })}>
            Add transaction
          </Button>
        )}
      </div>
      {!!held.data?.count && canUpload && <p>{held.data.count} held orders. <Link to="/finance/shopee-uploads/fix">Fix</Link></p>}
      <FinanceReportHeader
        scope={filters.scope}
        scopes={scopes.data}
        period={filters.period}
        cutoff={recap.data?.period.end}
        statuses={recap.data?.statuses ?? []}
        onScopeChange={value => { setEditor(undefined); setDeleting(undefined); updateFilter('scope', value) }}
        onPeriodChange={value => { setEditor(undefined); setDeleting(undefined); updateFilter('period', value) }}
      />
      {referenceError && <ErrorState error={referenceError.error} onRetry={referenceError.refetch} />}
      {isLoading && <Loading />}
      {!isLoading && !referenceError && ready && scopeOptions && (
        <>
          <RecapFilterBar
            filters={effectiveFilters}
            accounts={filteredAccounts}
            scopes={scopeOptions}
            subcategories={subcategories.data ?? []}
            onChange={(key, value) => updateFilter(key, value, key === 'entity' && !!filters.account && (!account || (!!value && accounts.find(option => option.id === account)?.business_entity_id !== value)))}
          />
          {needsOpenings ? (
            <OpeningsPrompt entity={setupEntity} />
          ) : (
            <QueryState query={recap}>
              {listing => (
                <>
                  <RecapTable
                    listing={listing}
                    filters={effectiveFilters}
                    accounts={accounts}
                    scopes={scopeOptions}
                    onEdit={canWrite ? row => setEditor({ context, row }) : undefined}
                    onDelete={canWrite ? row => setDeleting({ context, row }) : undefined}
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
          entities={scopes.data?.entities ?? []}
          subcategories={subcategories.data ?? []}
          onClose={() => setEditor(undefined)}
        />
      )}
      {canWrite && recap.data && deleting?.context === context && (
        <RecapDeleteDialog
          row={deleting.row}
          accounts={accounts}
          onClose={() => setDeleting(undefined)}
          onDeleted={() => {
            setDeleting(undefined)
            // A page left with no rows no longer exists, so its refetch would fail.
            const page = filters.page ?? 1
            const removed = deleting.row.transfer_pair ? 2 : 1
            if (page > 1 && recap.data.results.length <= removed) updateFilter('page', String(page - 1))
          }}
        />
      )}
    </div>
  )
}
