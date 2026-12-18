import { Link } from 'react-router-dom'
import { Empty, ErrorState, Loading } from '../../components/ui/queryPrimitives'
import { usePnlChannels } from '../../hooks/api/usePnlReports'
import { jakartaDay } from '../../hooks/finance/financePeriod'
import { formatIDR } from '../../lib/utils'
import type { FinanceScopeOptions, PnlSalesExpenses } from '../../types/finance'
import { categoryOptions } from './recapOptions'

interface SalesExpensesReportProps {
  data: PnlSalesExpenses
  params: URLSearchParams
  scopes: FinanceScopeOptions | undefined
}

export function SalesExpensesReport({ data, params, scopes }: SalesExpensesReportProps) {
  const channels = usePnlChannels(data.channels.length > 0)
  const expenses = data.expenses.filter(card => card.subcategories.length > 0)
  if (!data.channels.length && !expenses.length) return <Empty message="No sales or expenses for this period." />
  return (
    <>
      {data.channels.length > 0 && channels.isLoading && <Loading />}
      {data.channels.length > 0 && channels.isError && <ErrorState error={channels.error} onRetry={channels.refetch} />}
      <div className="grid gap-4 md:grid-cols-2">
      {data.channels.map(card => {
        const link = new URLSearchParams(params)
        link.set('channel', card.channel)
        return <section key={`${card.entity}:${card.channel}`} className="rounded-lg border p-4 space-y-2">
          <h2 className="font-semibold">
            {channels.data?.find(channel => channel.id === card.channel)?.display_name
              ?? ({ SHOPEE: 'Shopee', TIKTOK: 'TikTok', MANUAL: 'Manual' } as Record<string, string>)[card.channel.toUpperCase()]
              ?? card.channel}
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
      })}
      {expenses.map(card => <section key={card.category} className="rounded-lg border p-4 space-y-2">
        <h2 className="font-semibold">{card.category} {formatIDR(card.total)}</h2>
        {card.subcategories.map(sub => <details key={`${sub.id}:${sub.name}`}>
          <summary>{sub.name} {formatIDR(sub.total)}</summary>
          {sub.rows.map(row => {
            const date = jakartaDay(row.date)
            const link = new URLSearchParams(params)
            const category = categoryOptions.find(option => option.name.toLowerCase() === card.category.toLowerCase())?.id
              ?? (card.category.toLowerCase() === 'other' ? 'OTHERS' : card.category)
            link.set('category', category)
            if (sub.id) link.set('subcategory', sub.id)
            link.set('date_from', date)
            link.set('date_to', date)
            return <p key={row.id}>
              <Link className="text-primary underline" to={`/finance/recap?${link}`}>
                <time dateTime={row.date}>{date}</time> · {row.label}
              </Link> {formatIDR(row.amount)}
            </p>
          })}
        </details>)}
      </section>)}
      </div>
    </>
  )
}
