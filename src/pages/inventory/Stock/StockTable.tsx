/**
 * StockTable — table body for StockPage.
 *
 * Owns: the table element, header (with select-all checkbox), loading row, and
 * empty row. Each body row is a StockRow.
 */
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../../components/ui/table'
import { Loading, ErrorState, Empty } from '../../../components/ui/queryPrimitives'
import type { ApiError } from '../../../lib/errors'
import type { ProductVariantStock } from '../../../types/inventory'
import type { PendingChange, AdjustType, StockCostInput, indexStockSummary } from '../../../hooks/inventory/stockHelpers'
import { StockRow } from './StockRow'

export interface StockTableProps {
  canEdit: boolean
  isLoading: boolean
  isError: boolean
  error: ApiError | null
  onRetry: () => void
  data: { results: ProductVariantStock[] } | undefined
  pending: Record<string, PendingChange>
  rowInputs: Record<string, string>
  rowTypes: Record<string, AdjustType>
  costs: Record<string, StockCostInput>
  stockSummaryByVariant: ReturnType<typeof indexStockSummary>
  onSetCost: (id: string, cost: StockCostInput) => void
  selected: Set<string>
  allOnPageSelected: boolean
  adjustIsPending: boolean
  onToggleSelectAll: () => void
  onToggleSelect: (id: string) => void
  onSetRowInputs: React.Dispatch<React.SetStateAction<Record<string, string>>>
  onStageChange: (v: ProductVariantStock, type: AdjustType) => void
  onUnstage: (variantId: string) => void
  onSave: (ids: string[]) => void
}

export function StockTable({
  canEdit,
  isLoading,
  isError,
  error,
  onRetry,
  data,
  pending,
  rowInputs,
  rowTypes,
  costs,
  stockSummaryByVariant,
  onSetCost,
  selected,
  allOnPageSelected,
  adjustIsPending,
  onToggleSelectAll,
  onToggleSelect,
  onSetRowInputs,
  onStageChange,
  onUnstage,
  onSave,
}: StockTableProps) {
  const colSpan = canEdit ? 8 : 5

  return (
    <div className="rounded-lg border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            {canEdit && (
              <TableHead className="w-10">
                <input
                  type="checkbox"
                  aria-label="Select all SKUs"
                  checked={allOnPageSelected}
                  disabled={data?.results.every(v => v.mirror_of)}
                  onChange={onToggleSelectAll}
                  className="rounded border-gray-300 cursor-pointer"
                />
              </TableHead>
            )}
            <TableHead>Product</TableHead>
            <TableHead>SKU Variant</TableHead>
            <TableHead>Category</TableHead>
            <TableHead className="text-right">Current Stock</TableHead>
            {canEdit && (
              <>
                <TableHead className="text-center w-56">Change</TableHead>
                <TableHead className="text-center w-24">Preview</TableHead>
                <TableHead className="w-28" />
              </>
            )}
          </TableRow>
        </TableHeader>
        <TableBody>
          {isLoading ? (
            <TableRow>
              <TableCell colSpan={colSpan} className="py-10">
                <Loading />
              </TableCell>
            </TableRow>
          ) : isError && error ? (
            <TableRow>
              <TableCell colSpan={colSpan}>
                <ErrorState error={error} onRetry={onRetry} />
              </TableCell>
            </TableRow>
          ) : data?.results.length === 0 ? (
            <TableRow>
              <TableCell colSpan={colSpan}>
                <Empty message="No variants found" />
              </TableCell>
            </TableRow>
          ) : data?.results.map(v => (
            <StockRow
              key={v.id}
              v={v}
              canEdit={canEdit}
              pending={pending}
              rowInputs={rowInputs}
              rowTypes={rowTypes}
              cost={costs[v.id] ?? {}}
              latestCost={stockSummaryByVariant.get(v.id)?.latest_layer_unit_cost}
              onSetCost={onSetCost}
              selected={selected}
              adjustIsPending={adjustIsPending}
              onToggleSelect={onToggleSelect}
              onSetRowInputs={onSetRowInputs}
              onStageChange={onStageChange}
              onUnstage={onUnstage}
              onSave={onSave}
            />
          ))}
        </TableBody>
      </Table>
    </div>
  )
}
