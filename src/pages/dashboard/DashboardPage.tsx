import { useSearchParams } from 'react-router-dom'
import { useDashboardKPIs } from '../../hooks/api/useFinance'
import { jakartaDay } from '../../hooks/finance/financePeriod'
import { serverMessage } from '../../lib/errors'
import { Input } from '../../components/ui/input'
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card'
import { formatIDR } from '../../lib/utils'
import { ErrorState, QueryState } from '../../components/ui/queryPrimitives'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend } from 'recharts'
import { TrendingUp, TrendingDown, DollarSign, AlertCircle } from 'lucide-react'

export default function DashboardPage() {
  const [search, setSearch] = useSearchParams()
  const today = jakartaDay(new Date().toISOString())
  // `??`: an emptied date stays in the URL as '' and must not fall back to the default.
  const startDate = search.get('from') ?? `${today.slice(0, 8)}01`
  const endDate = search.get('to') ?? today
  const setDate = (key: 'from' | 'to', value: string) => setSearch(current => {
    const next = new URLSearchParams(current)
    next.set(key, value)
    return next
  })
  const kpisQuery = useDashboardKPIs(startDate, endDate)

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-end gap-2">
        <Input aria-label="From" type="date" value={startDate} onChange={e => setDate('from', e.target.value)} className="w-40 text-sm" />
        <span className="text-muted-foreground text-sm">to</span>
        <Input aria-label="To" type="date" value={endDate} onChange={e => setDate('to', e.target.value)} className="w-40 text-sm" />
      </div>
      {kpisQuery.error ? (
        <ErrorState error={{ ...kpisQuery.error, message: serverMessage(kpisQuery.error) }} onRetry={kpisQuery.refetch} />
      ) : (
        <QueryState query={kpisQuery} emptyMessage="No data available.">
          {(kpis) => {
            const kpiCards = [
              { label: 'Total Revenue', value: formatIDR(kpis.total_revenue), icon: <TrendingUp className="h-4 w-4 text-emerald-500" /> },
              { label: 'Total Expenses', value: formatIDR(kpis.total_expenses), icon: <TrendingDown className="h-4 w-4 text-red-500" /> },
              { label: 'Gross Profit', value: formatIDR(kpis.gross_profit), icon: <DollarSign className="h-4 w-4 text-blue-500" /> },
              { label: 'Outstanding Payables', value: formatIDR(kpis.outstanding_payables), icon: <AlertCircle className="h-4 w-4 text-yellow-500" /> },
              { label: 'Outstanding Receivables', value: formatIDR(kpis.outstanding_receivables), icon: <AlertCircle className="h-4 w-4 text-orange-500" /> },
              { label: 'Total Orders', value: String(kpis.total_orders), icon: <TrendingUp className="h-4 w-4 text-purple-500" /> },
            ]

            return (
              <div className="space-y-6">
                <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
                  {kpiCards.map(card => (
                    <Card key={card.label}>
                      <CardHeader className="pb-2">
                        <div className="flex items-center justify-between">
                          <CardTitle>{card.label}</CardTitle>
                          {card.icon}
                        </div>
                      </CardHeader>
                      <CardContent>
                        <p className="text-2xl font-bold text-foreground">{card.value}</p>
                      </CardContent>
                    </Card>
                  ))}
                </div>

                {kpis.monthly_revenue?.length > 0 && (
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base font-semibold text-foreground">Revenue vs Expenses</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <ResponsiveContainer width="100%" height={280}>
                        <BarChart data={kpis.monthly_revenue.map(m => ({ month: m.month, revenue: Number(m.revenue), expenses: Number(m.expenses) }))}>
                          <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                          <YAxis tickFormatter={(v: number) => `${(v / 1_000_000).toFixed(0)}M`} tick={{ fontSize: 12 }} />
                          <Tooltip formatter={(v) => formatIDR(Number(v))} />
                          <Legend />
                          <Bar dataKey="revenue" name="Revenue" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                          <Bar dataKey="expenses" name="Expenses" fill="#f87171" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </CardContent>
                  </Card>
                )}
              </div>
            )
          }}
        </QueryState>
      )}
    </div>
  )
}
