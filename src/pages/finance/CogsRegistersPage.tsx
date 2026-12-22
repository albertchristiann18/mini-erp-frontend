import { Link, useSearchParams } from 'react-router-dom'
import { Pagination } from '../../components/Pagination'
import { Input } from '../../components/ui/input'
import { ErrorState, Loading, QueryState } from '../../components/ui/queryPrimitives'
import { useCogsRegister, usePnlChannels } from '../../hooks/api/usePnlReports'
import { useRecapFilters } from '../../hooks/finance/useRecapFilters'
import { channelName, reportParams } from '../../hooks/finance/financePeriod'
import { FinanceReportHeader } from './FinanceReportHeader'
import { CogsRegisterTable } from './CogsRegisterTable'
import { EntityFilter } from './EntityFilter'

interface CogsRegistersPageProps { kind: 'sales' | 'endorse' }

export default function CogsRegistersPage({ kind }: CogsRegistersPageProps) {
  const [search, setSearch] = useSearchParams()
  const { filters, scopes, cutoff, registerReady: ready } = useRecapFilters()
  const params: Record<string, string> = { scope: filters.scope, period: filters.period }
  if (filters.entity) params.entity = filters.entity
  for (const key of ['date_from', 'date_to', 'sku', 'page', ...(kind === 'sales' ? ['channel'] : [])]) {
    const value = search.get(key)
    if (value) params[key] = value
  }
  const report = useCogsRegister(kind, params, ready)
  const channels = usePnlChannels(kind === 'sales')
  const referenceError = scopes.isError ? scopes : !filters.period && cutoff.isError ? cutoff : undefined
  function update(key: string, value: string) {
    setSearch(current => {
      const next = new URLSearchParams(current)
      if (value) next.set(key, value)
      else next.delete(key)
      if (key !== 'page') next.delete('page')
      if (key === 'scope' || key === 'channel') next.delete('entity')
      return next
    })
  }
  const back = reportParams(search, filters.scope, filters.period)
  return <div className="space-y-4">
    <h1 className="text-2xl font-semibold">COGS {kind === 'sales' ? 'Sales' : 'Endorse'}</h1>
    {kind === 'sales' && <Link className="text-primary underline" to={`/finance/reports/sales-expenses?${back}`}>Back to Sales &amp; Expenses</Link>}
    <FinanceReportHeader scope={filters.scope} scopes={scopes.data} period={filters.period} cutoff={report.data?.period.end} statuses={report.data?.statuses ?? []} onScopeChange={value => update('scope', value)} onPeriodChange={value => update('period', value)} />
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Register filters">
      <EntityFilter scope={filters.scope} scopes={scopes.data} value={params.entity ?? ''} onChange={value => update('entity', value)} />
      <label className="grid gap-1 text-sm">From date<Input type="date" value={params.date_from ?? ''} max={params.date_to} onChange={event => update('date_from', event.target.value)} /></label>
      <label className="grid gap-1 text-sm">To date<Input type="date" value={params.date_to ?? ''} min={params.date_from} onChange={event => update('date_to', event.target.value)} /></label>
      <label className="grid gap-1 text-sm">SKU<Input value={params.sku ?? ''} onChange={event => update('sku', event.target.value)} /></label>
      {kind === 'sales' && <label className="grid gap-1 text-sm">Channel<select className="h-9 rounded-md border bg-background px-2" value={params.channel ?? ''} disabled={channels.isLoading} onChange={event => update('channel', event.target.value)}>
        <option value="">All</option>
        {channels.isLoading && <option disabled>Loading channels…</option>}
        {params.channel && !channels.data?.some(channel => channel.id === params.channel) && !['SHOPEE', 'TIKTOK', 'MANUAL'].includes(params.channel) && <option value={params.channel}>{channelName(params.channel, channels.data)}</option>}
        {['SHOPEE', 'TIKTOK', 'MANUAL'].map(channel => <option key={channel} value={channel}>{channelName(channel)}</option>)}
        {channels.data?.map(channel => <option key={channel.id} value={channel.id}>{channel.display_name}</option>)}
      </select>{channels.isLoading && <span role="status">Loading channels…</span>}</label>}
    </div>
    {kind === 'sales' && channels.isError && <ErrorState error={channels.error} onRetry={channels.refetch} />}
    {referenceError ? <ErrorState error={referenceError.error} onRetry={referenceError.refetch} /> : !ready ? <Loading /> : <QueryState query={report}>{listing => <>
      <CogsRegisterTable listing={listing} kind={kind} channels={channels.data} scopes={scopes.data} scope={filters.scope} />
      <Pagination page={filters.page ?? 1} totalPages={listing.next ? Math.ceil(listing.count / listing.results.length) : (filters.page ?? 1)} onPageChange={page => update('page', String(page))} isLoading={report.isFetching} />
    </>}</QueryState>}
  </div>
}
