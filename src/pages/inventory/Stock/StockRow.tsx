/**
 * StockRow — one StockTable row: per-row change controls (inline +/−/= buttons,
 * qty input, save/unstage) and the preview column.
 */
import { Save, X } from 'lucide-react'
import { Button } from '../../../components/ui/button'
import { Input } from '../../../components/ui/input'
import { Badge } from '../../../components/ui/badge'
import { TableCell, TableRow } from '../../../components/ui/table'
import type { ProductVariantStock } from '../../../types/inventory'
import type { PendingChange, AdjustType, StockCostInput } from '../../../hooks/inventory/stockHelpers'
import { adjustmentDelta, computePreview, formatAdjustment, stockCostFields } from '../../../hooks/inventory/stockHelpers'
import { StockCostFields } from './StockCostFields'
import { MirrorStockNote } from '../MirrorStockNote'

interface StockRowProps {
  v: ProductVariantStock
  canEdit: boolean
  pending: Record<string, PendingChange>
  rowInputs: Record<string, string>
  rowTypes: Record<string, AdjustType>
  cost: StockCostInput
  latestCost?: string | null
  onSetCost: (id: string, cost: StockCostInput) => void
  selected: Set<string>
  adjustIsPending: boolean
  onToggleSelect: (id: string) => void
  onSetRowInputs: React.Dispatch<React.SetStateAction<Record<string, string>>>
  onStageChange: (v: ProductVariantStock, type: AdjustType) => void
  onUnstage: (variantId: string) => void
  onSave: (ids: string[]) => void
}

export function StockRow({
  v,
  canEdit,
  pending,
  rowInputs,
  rowTypes,
  cost,
  latestCost,
  onSetCost,
  selected,
  adjustIsPending,
  onToggleSelect,
  onSetRowInputs,
  onStageChange,
  onUnstage,
  onSave,
}: StockRowProps) {
  const hasLockedType = rowTypes[v.id] !== undefined
  const lockedType = rowTypes[v.id]
  const hasPending = !!pending[v.id]
  const isSelected = selected.has(v.id)
  const type = lockedType ?? pending[v.id]?.type
  const qty = hasLockedType ? Number(rowInputs[v.id]?.trim() || NaN) : pending[v.id]?.qty
  const validQty = qty !== undefined && Number.isInteger(qty) && qty >= 0
  const delta = type && validQty ? adjustmentDelta(type, qty, v.physical_qty) : 0

  const previewQty = hasLockedType ? (() => {
    const inputVal = rowInputs[v.id]
    const inputNum = parseInt(inputVal ?? '')
    return (!isNaN(inputNum) && inputNum >= 0)
      ? computePreview(v.physical_qty, lockedType, inputNum)
      : null
  })() : hasPending
    ? computePreview(v.physical_qty, pending[v.id].type, pending[v.id].qty)
    : null

  return (
    <TableRow
      className={
        (hasLockedType || hasPending)
          ? 'bg-yellow-50 dark:bg-yellow-950/20'
          : isSelected
            ? 'bg-blue-50/50 dark:bg-blue-950/10'
            : ''
      }
    >
      {canEdit && (
        <TableCell>
          <input type="checkbox" aria-label={`Select ${v.sku_variant_code}`} checked={isSelected} disabled={!!v.mirror_of} onChange={() => onToggleSelect(v.id)} className="rounded border-gray-300 cursor-pointer" />
        </TableCell>
      )}
      <TableCell className="font-medium">
        {v.product_name}
        {v.mirror_of && <MirrorStockNote entityName={v.mirror_of.business_entity_name} className="text-xs font-normal" />}
      </TableCell>
      <TableCell className="font-mono text-xs text-muted-foreground">{v.sku_variant_code}</TableCell>
      <TableCell className="text-muted-foreground text-sm">{v.category_name}</TableCell>
      <TableCell className="text-right font-medium tabular-nums">{v.physical_qty}</TableCell>

      {canEdit && (
        <>
          <TableCell>
            {hasLockedType ? (
              <div className="flex items-center gap-1">
                <Input
                  type="number"
                  min={0}
                  className="h-7 w-16 text-xs"
                  placeholder="Qty"
                  aria-label={`Quantity for ${v.sku_variant_code}`}
                  value={rowInputs[v.id] ?? ''}
                  onChange={e => onSetRowInputs(prev => ({ ...prev, [v.id]: e.target.value }))}
                />
                {lockedType === 'min' && (
                  <Button size="icon" variant="outline" className="h-7 w-7 text-red-600 dark:text-red-400"
                          onClick={() => onStageChange(v, 'min')} title="Subtract">
                    −
                  </Button>
                )}
                {lockedType === 'set' && (
                  <Button size="icon" variant="outline" className="h-7 w-7 text-muted-foreground"
                          onClick={() => onStageChange(v, 'set')} title="Set to">
                    =
                  </Button>
                )}
                {lockedType === 'add' && (
                  <Button size="icon" variant="outline" className="h-7 w-7 text-green-600 dark:text-green-400"
                          onClick={() => onStageChange(v, 'add')} title="Add">
                    +
                  </Button>
                )}
              </div>
            ) : hasPending ? (
              <div className="flex justify-center">
                <Badge variant="outline" className="font-mono text-xs">
                  {formatAdjustment(pending[v.id].type, pending[v.id].qty)}
                </Badge>
              </div>
            ) : (
              <div className="flex items-center gap-1">
                <Input
                  type="number"
                  min={0}
                  className="h-7 w-16 text-xs"
                  placeholder="Qty"
                  aria-label={`Quantity for ${v.sku_variant_code}`}
                  value={rowInputs[v.id] ?? ''}
                  disabled={!!v.mirror_of}
                  onChange={e => onSetRowInputs(prev => ({ ...prev, [v.id]: e.target.value }))}
                  onKeyDown={e => e.key === 'Enter' && onStageChange(v, 'add')}
                />
                <Button size="icon" variant="outline" className="h-7 w-7 text-red-600 dark:text-red-400"
                        disabled={!rowInputs[v.id] || isNaN(parseInt(rowInputs[v.id] ?? ''))}
                        onClick={() => onStageChange(v, 'min')} title="Subtract">
                  −
                </Button>
                <Button size="icon" variant="outline" className="h-7 w-7 text-muted-foreground"
                        disabled={!rowInputs[v.id] || isNaN(parseInt(rowInputs[v.id] ?? ''))}
                        onClick={() => onStageChange(v, 'set')} title="Set to">
                  =
                </Button>
                <Button size="icon" variant="outline" className="h-7 w-7 text-green-600 dark:text-green-400"
                        disabled={!rowInputs[v.id] || isNaN(parseInt(rowInputs[v.id] ?? ''))}
                        onClick={() => onStageChange(v, 'add')} title="Add">
                  +
                </Button>
              </div>
            )}
            <StockCostFields delta={delta} value={cost} latestCost={latestCost} onChange={input => onSetCost(v.id, input)} />
          </TableCell>

          <TableCell className="text-center tabular-nums">
            {previewQty !== null ? (
              <span className={previewQty !== v.physical_qty ? 'font-semibold text-blue-600 dark:text-blue-400' : 'font-medium'}>
                {previewQty}
              </span>
            ) : (
              <span className="text-muted-foreground text-xs">—</span>
            )}
          </TableCell>

          <TableCell>
            <div className="flex items-center gap-1 justify-end">
              {(hasLockedType || hasPending) ? (
                <>
                  <Button size="sm" className="h-7 text-xs"
                          onClick={() => onSave([v.id])}
                          disabled={adjustIsPending || !validQty || !stockCostFields(delta, cost, latestCost)}>
                    <Save className="h-3 w-3 mr-1" /> Save
                  </Button>
                  <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => onUnstage(v.id)}>
                    <X className="h-3 w-3" />
                  </Button>
                </>
              ) : null}
            </div>
          </TableCell>
        </>
      )}
    </TableRow>
  )
}
