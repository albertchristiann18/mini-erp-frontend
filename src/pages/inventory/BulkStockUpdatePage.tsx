import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useWarehouses, useAdjustStock, useSearchVariantStocks, useInventorySummary } from '../../hooks/api/inventory'
import type { ProductVariantStock, StockAdjustmentType } from '../../types/inventory'
import { adjustmentDelta, indexStockSummary, prepareBulkStockUpdates, stockAdjustmentError, type StockCostInput } from '../../hooks/inventory/stockHelpers'
import { StockCostFields } from './Stock/StockCostFields'
import { MirrorStockNote } from './MirrorStockNote'
import { ErrorState, Loading } from '../../components/ui/queryPrimitives'
import { Input } from '../../components/ui/input'
import { Button } from '../../components/ui/button'
import { WibDateTimeField } from '../../components/ui/WibDateTimeField'
import { useActionDate } from '../../hooks/useActionDate'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../components/ui/select'
import { toast } from '../../lib/toast'
import { ArrowLeft } from 'lucide-react'

interface BulkRow {
  id: number
  variant_id: string
  product_name: string
  variant_name: string
  sku_variant_code: string
  warehouse_id: string
  qty: string
  type: StockAdjustmentType
  cost: StockCostInput
  mirror_of: ProductVariantStock['mirror_of']
}

export default function BulkStockUpdatePage() {
  const navigate = useNavigate()
  const { data: warehousesData } = useWarehouses()
  const bulkMutation = useAdjustStock()
  const summaryQuery = useInventorySummary()
  const summary = indexStockSummary(summaryQuery?.data)

  const warehouses = warehousesData?.results ?? []

  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState<ProductVariantStock[]>([])
  const [hasSearched, setHasSearched] = useState(false)
  const [rows, setRows] = useState<BulkRow[]>([])
  const [result, setResult] = useState<{ successful: number; failed: number } | null>(null)
  const searchMutation = useSearchVariantStocks()
  const isSearching = searchMutation.isPending
  const date = useActionDate('bulk-stock-date', rows.length > 0)

  const handleSearch = async () => {
    const q = searchQuery.trim()
    if (!q) {
      setSearchResults([])
      setHasSearched(false)
      return
    }
    try {
      const res = await searchMutation.mutateAsync({ search: q, page_size: 50 })
      setSearchResults(res.results)
      setHasSearched(true)
    } catch {
      toast.error('Search failed')
    }
  }

  const addRow = (v: ProductVariantStock) => {
    setRows(prev => [...prev, {
      id: Date.now(),
      variant_id: v.id,
      product_name: v.product_name,
      variant_name: v.name,
      sku_variant_code: v.sku_variant_code,
      warehouse_id: '',
      qty: '',
      type: 'add',
      cost: {},
      mirror_of: v.mirror_of,
    }])
  }

  const updateRow = (id: number, change: Partial<BulkRow>) => {
    setRows(prev => prev.map(r => r.id === id ? { ...r, ...change } : r))
  }

  const removeRow = (id: number) => {
    setRows(prev => prev.filter(r => r.id !== id))
  }

  const rowStock = (row: BulkRow) => {
    const variant = summary.get(row.variant_id)
    const current = row.warehouse_id ? variant?.warehouse_stocks[row.warehouse_id] ?? 0 : variant?.total_qty
    return { current, latestCost: variant?.latest_layer_unit_cost }
  }
  const { mixedWarehouses, duplicateVariants, missingStock, updates } = prepareBulkStockUpdates(rows.filter(row => !row.mirror_of), summary)
  const handleSubmit = async () => {
    if (!updates) return
    const when = date.read()
    if (!when) return
    try {
      const res = await bulkMutation.mutateAsync(updates.map(update => ({ ...update, ...when })))
      setResult({ successful: res.summary?.successful ?? 0, failed: res.summary?.failed ?? 0 })
      toast.success(`Updated ${res.summary?.successful ?? 0} stocks`)
      setRows([])
    } catch (error) {
      if (!date.fail(error)) toast.error(stockAdjustmentError(error))
    }
  }

  return (
    <div className="space-y-6 max-w-5xl">
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="sm" onClick={() => navigate('/inventory/stock')}>
          <ArrowLeft className="h-4 w-4 mr-1" /> Back to Stock
        </Button>
        <Button variant="outline" size="sm" onClick={() => navigate('/marketplace/reconcile')}>
          Marketplace Reconcile
        </Button>
      </div>

      <div className="rounded-lg border bg-card p-4 space-y-3">
        <h2 className="text-sm font-semibold">Step 1 — Search Product</h2>
        <div className="flex items-center gap-2">
          <Input
            placeholder="Search by product name or SKU..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleSearch()}
            className="w-[360px]"
          />
          <Button variant="outline" onClick={handleSearch} disabled={isSearching}>
            {isSearching ? 'Searching...' : 'Search'}
          </Button>
        </div>

        {hasSearched && (
          <div className="rounded-md border divide-y max-h-72 overflow-y-auto">
            {searchResults.length === 0 ? (
              <div className="p-4 text-center text-sm text-muted-foreground">No products found</div>
            ) : (
              searchResults.map(v => (
                <div key={v.id} className="flex items-center justify-between px-3 py-2">
                  <div>
                    <p className="text-sm font-medium">{v.product_name} · {v.name}</p>
                    <p className="text-xs text-muted-foreground font-mono">{v.sku_variant_code}</p>
                    {v.mirror_of && <MirrorStockNote entityName={v.mirror_of.business_entity_name} className="text-xs" />}
                  </div>
                  <Button size="sm" variant="outline" disabled={!!v.mirror_of} onClick={() => addRow(v)}>
                    + Add
                  </Button>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {rows.length > 0 && (
        <div className="rounded-lg border bg-card p-4 space-y-3">
          <h2 className="text-sm font-semibold">Step 2 — Set Warehouse & Quantity</h2>
          {summaryQuery?.isLoading && <Loading />}
          {summaryQuery?.isError && <ErrorState error={summaryQuery.error} onRetry={summaryQuery.refetch} compact />}
          {missingStock && summaryQuery?.isSuccess && <p role="alert" className="text-sm text-destructive">Current stock is unavailable for one or more Set rows.</p>}
          {mixedWarehouses && <p role="alert" className="text-sm text-destructive">Choose the same warehouse for all rows.</p>}
          {duplicateVariants && <p role="alert" className="text-sm text-destructive">Enter one change per variant.</p>}
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left">
                  <th className="p-2">Product / Variant</th>
                  <th className="p-2">SKU</th>
                  <th className="p-2 text-right">Current QTY</th>
                  <th className="p-2 text-right">After</th>
                  <th className="p-2">Warehouse</th>
                  <th className="p-2">Type</th>
                  <th className="p-2">Qty</th>
                  <th className="p-2">Cost or Reason</th>
                  <th className="p-2"></th>
                </tr>
              </thead>
              <tbody>
                {rows.map(row => {
                  const { current, latestCost } = rowStock(row)
                  const delta = row.qty.trim() && current !== undefined ? adjustmentDelta(row.type, Number(row.qty), current) : 0
                  const after = current !== undefined && row.qty.trim() ? current + delta : null
                  return (
                  <tr key={row.id} className="border-b">
                    <td className="p-2">
                      <p className="font-medium">{row.product_name}</p>
                      <p className="text-xs text-muted-foreground">{row.variant_name}</p>
                    </td>
                    <td className="p-2 font-mono text-xs text-muted-foreground">{row.sku_variant_code}</td>
                    <td className="p-2 text-right tabular-nums text-muted-foreground">
                      {current?.toLocaleString() ?? '—'}
                    </td>
                    <td className="p-2 text-right tabular-nums font-medium">
                      {after === null ? '—' : (
                        <span className={after < 0 ? 'text-red-600 dark:text-red-400' : undefined}>
                          {Math.max(0, after).toLocaleString()}
                        </span>
                      )}
                    </td>
                    <td className="p-2">
                      <Select value={row.warehouse_id} onValueChange={id => updateRow(row.id, { warehouse_id: id })}>
                        <SelectTrigger className="w-[160px]"><SelectValue placeholder="Select warehouse" /></SelectTrigger>
                        <SelectContent>
                          {warehouses.map(w => (
                            <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </td>
                    <td className="p-2">
                      <Select value={row.type} onValueChange={(type: StockAdjustmentType) => updateRow(row.id, { type })}>
                        <SelectTrigger className="w-[100px]"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="add">Add</SelectItem>
                          <SelectItem value="set">Set</SelectItem>
                          <SelectItem value="min">Remove</SelectItem>
                        </SelectContent>
                      </Select>
                    </td>
                    <td className="p-2">
                      <Input
                        type="number"
                        aria-label="Qty"
                        min={0}
                        value={row.qty}
                        onChange={e => updateRow(row.id, { qty: e.target.value })}
                        className="w-[80px]"
                      />
                    </td>
                    <td className="p-2">
                      <StockCostFields delta={delta} value={row.cost} latestCost={latestCost}
                        onChange={cost => updateRow(row.id, { cost })} />
                    </td>
                    <td className="p-2">
                      <Button variant="ghost" size="sm" onClick={() => removeRow(row.id)}>×</Button>
                    </td>
                  </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          <WibDateTimeField {...date.field} />

          <div className="flex items-center gap-3 pt-2">
            <Button
              onClick={handleSubmit}
              disabled={bulkMutation.isPending || !updates}
            >
              {bulkMutation.isPending ? 'Updating...' : `Update ${rows.length} Row${rows.length !== 1 ? 's' : ''}`}
            </Button>
            <Button variant="outline" onClick={() => setRows([])}>Clear All</Button>
          </div>
        </div>
      )}

      {result && (
        <div className="rounded-lg border bg-muted p-4">
          <p className="text-sm font-medium">Update complete</p>
          <p className="text-sm">Successful: {result.successful} · Failed: {result.failed}</p>
        </div>
      )}
    </div>
  )
}
