import { Link } from 'react-router-dom'
import { useState } from 'react'
import { Empty, ErrorState, Loading } from '../../components/ui/queryPrimitives'
import { usePnlChannels, usePnlReport } from '../../hooks/api/usePnlReports'
import { channelName, jakartaDay } from '../../hooks/finance/financePeriod'
import { formatIDR } from '../../lib/utils'
import type { FinanceScopeOptions, PnlSalesExpenses } from '../../types/finance'
import { categoryOptions } from './recapOptions'

interface SalesExpensesReportProps {
  data: PnlSalesExpenses
  params: URLSearchParams
  scopes: FinanceScopeOptions | undefined
}

export function SalesExpensesReport({ data, params, scopes }: SalesExpensesReportProps) {
  const [expanded, setExpanded] = useState<string[]>([])
  const channels = usePnlChannels(data.channels.length > 0)
  const grouped = !data.scope.startsWith('entity:') && !!(data.channels_by_brand?.length || data.channels_by_entity?.length)
  const totals = usePnlReport('income-statement', data.scope, params.get('period') ?? '', grouped)
  const lines = totals.data && 'lines' in totals.data ? totals.data.lines : []
  const gross = lines.find(line => line.key === 'gross')
  const net = lines.find(line => line.key === 'net')
  const amount = (value: `${number}` | null | undefined) => value == null ? '—' : formatIDR(value)
  const label = (name: string, grossAmount: `${number}` | null | undefined, netAmount: `${number}` | null | undefined) => totals.data ? `${name} · Gross Revenue ${amount(grossAmount)} · Net Revenue ${amount(netAmount)}` : name
  const expenses = data.expenses.filter(card => card.subcategories.length > 0)
  if (!data.channels.length && !expenses.length) return <Empty message="No sales or expenses for this period." />
  const toggle = (key: string) => setExpanded(current => current.includes(key) ? current.filter(item => item !== key) : [...current, key])
  const disclosure = (key: string, label: string) => <button type="button" aria-expanded={expanded.includes(key)} onClick={() => toggle(key)}><span aria-hidden="true">{expanded.includes(key) ? '▾ ' : '▸ '}</span>{label}</button>
  const entityName = (id: string) => scopes?.entities.find(entity => entity.id === id)?.name ?? id
  const brandName = (id: string) => scopes?.brands.find(brand => brand.id === id)?.name ?? id
  const renderChannels = (cards: PnlSalesExpenses['channels']) => cards.map(card => {
        const link = new URLSearchParams(params)
        link.set('channel', card.channel)
        link.set('entity', card.entity)
        return <section key={`${card.entity}:${card.channel}`} className="rounded-lg border p-4 space-y-2">
          <h2 className="font-semibold">
            {channelName(card.channel, channels.data)}
          </h2>
          <p>{scopes?.entities.find(entity => entity.id === card.entity)?.name ?? card.entity}</p>
          <p><Link className="text-primary underline" to={`/finance/cogs-sales?${link}`}>Gross Revenue</Link> {formatIDR(card.gross)}</p>
          <p>Refunds {formatIDR(card.refunds)}</p>
          <p>Seller vouchers {formatIDR(card.seller_vouchers)}</p>
          <details>
            <summary>Marketplace Fee {formatIDR(card.marketplace_fee.total)}</summary>
            {card.marketplace_fee.items.map(item => <p key={item.name}>{item.name} {formatIDR(item.amount)}</p>)}
          </details>
          <p>PPh 22 {formatIDR(card.pph22)}</p>
          <p>Return Cost {formatIDR(card.return_cost)}</p>
          <p>Net Revenue {formatIDR(card.net)}</p>
        </section>
      })
  const renderSubcategories = (card: PnlSalesExpenses['expenses'][number], subcategories: PnlSalesExpenses['expenses'][number]['subcategories']) => subcategories.map(sub => <details key={`${sub.id}:${sub.name}`}>
          <summary>{sub.name} {formatIDR(sub.total)}</summary>
          {sub.rows.map(row => {
            const date = jakartaDay(row.date)
            const link = new URLSearchParams(params)
            const category = categoryOptions.find(option => option.name.toLowerCase() === card.category.toLowerCase())?.id
              ?? (card.category.toLowerCase() === 'other' ? 'OTHERS' : card.category)
            link.set('category', category)
            link.set('entity', row.entity)
            if (sub.id) link.set('subcategory', sub.id)
            link.set('date_from', date)
            link.set('date_to', date)
            return <p key={row.id}>
              <Link className="text-primary underline" to={`/finance/recap?${link}`}>
                <time dateTime={row.date}>{date}</time> · {row.label}
              </Link> {formatIDR(row.amount)}
            </p>
          })}
        </details>)
  const renderEntities = (key: string, entities: NonNullable<PnlSalesExpenses['channels_by_entity']>) => entities.map(entity => <div key={entity.entity}>
    {disclosure(`${key}:${entity.entity}`, label(entityName(entity.entity), gross?.entities.find(item => item.entity === entity.entity)?.amount, net?.entities.find(item => item.entity === entity.entity)?.amount))}
    {expanded.includes(`${key}:${entity.entity}`) && renderChannels(entity.channels)}
  </div>)
  return <>
    {data.channels.length > 0 && channels.isLoading && <Loading />}
    {data.channels.length > 0 && channels.isError && <ErrorState error={channels.error} onRetry={channels.refetch} />}
    <section aria-label="Sales" className="grid gap-4 md:grid-cols-2">
      {grouped && totals.isLoading && <Loading />}
      {grouped && totals.isError && <ErrorState error={totals.error} onRetry={totals.refetch} />}
      {grouped && totals.data && <div><p>Gross Revenue {amount(gross?.amount)}</p><p>Net Revenue {amount(net?.amount)}</p></div>}
      {data.channels_by_brand ? data.channels_by_brand.map(brand => <div key={brand.brand}>
        {disclosure(`sales:${brand.brand}`, label(brandName(brand.brand), gross?.brands?.find(item => item.brand === brand.brand)?.amount, net?.brands?.find(item => item.brand === brand.brand)?.amount))}
        {expanded.includes(`sales:${brand.brand}`) && renderEntities(`sales:${brand.brand}`, brand.entities)}
      </div>) : data.channels_by_entity ? renderEntities('sales', data.channels_by_entity) : renderChannels(data.channels)}
    </section>
    <section aria-label="Expenses" className="grid gap-4 md:grid-cols-2">
      {expenses.map(card => <section key={card.category} className="rounded-lg border p-4 space-y-2">
        {card.entities ? <>
          {disclosure(`expense:${card.category}`, `${card.category} ${formatIDR(card.total)}`)}
          {expanded.includes(`expense:${card.category}`) && (card.brands ? card.brands.map(brand => <div key={brand.brand}>
            {disclosure(`expense:${card.category}:${brand.brand}`, `${brandName(brand.brand)} ${formatIDR(brand.total)}`)}
            {expanded.includes(`expense:${card.category}:${brand.brand}`) && brand.entities.map(entity => <div key={entity.entity}>
              {disclosure(`expense:${card.category}:${brand.brand}:${entity.entity}`, `${entityName(entity.entity)} ${formatIDR(entity.total)}`)}
              {expanded.includes(`expense:${card.category}:${brand.brand}:${entity.entity}`) && renderSubcategories(card, entity.subcategories)}
            </div>)}
          </div>) : card.entities.map(entity => <div key={entity.entity}>
            {disclosure(`expense:${card.category}:${entity.entity}`, `${entityName(entity.entity)} ${formatIDR(entity.total)}`)}
            {expanded.includes(`expense:${card.category}:${entity.entity}`) && renderSubcategories(card, entity.subcategories)}
          </div>))}
        </> : <><h2 className="font-semibold">{card.category} {formatIDR(card.total)}</h2>{renderSubcategories(card, card.subcategories)}</>}
      </section>)}
    </section>
  </>
}
