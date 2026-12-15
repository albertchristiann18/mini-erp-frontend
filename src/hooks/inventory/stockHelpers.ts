/**
 * stockHelpers — pure types and computation helpers for the StockPage domain.
 *
 * Owns: AdjustType, PendingChange types, and computePreview (pure function).
 * No side-effects, no imports from api/ or contexts/.
 */

import type { ApiError } from '../../lib/errors'
import type { InventorySummaryResponse, StockAdjustment, StockAdjustmentType, StockReductionReason } from '../../types/inventory'

export type AdjustType = StockAdjustmentType

export interface StockCostInput {
  unit_cost?: string
  reason?: StockReductionReason
  note?: string
}

export function indexStockSummary(summary: InventorySummaryResponse | undefined) {
  return new Map(summary?.products.flatMap(product => product.variants.map(variant => [variant.variant_id, variant] as const)))
}

export function adjustmentDelta(type: AdjustType, qty: number, current: number) {
  if (type === 'set') return qty - current
  return type === 'add' ? qty : -qty
}

export function stockCostFields(delta: number, input: StockCostInput, latestCost?: string | null): StockCostInput | undefined {
  if (delta > 0) {
    const unit_cost = input.unit_cost ?? latestCost ?? ''
    return /^\d{1,16}(?:\.\d{1,2})?$/.test(unit_cost) ? { unit_cost } : undefined
  }
  if (delta < 0) {
    const note = input.note?.trim()
    return input.reason ? { reason: input.reason, ...(note && { note }) } : undefined
  }
  return {}
}

export function costedStockUpdate(
  update: StockAdjustment, current: number, input: StockCostInput, latestCost?: string | null,
): StockAdjustment | undefined {
  if (!update.variant_id || !update.warehouse_id || !Number.isInteger(update.qty) || update.qty < 0) return
  const fields = stockCostFields(adjustmentDelta(update.type, update.qty, current), input, latestCost)
  if (fields) return { ...update, ...fields }
}

export function stockAdjustmentError(error: unknown) {
  const apiError = error as ApiError
  return apiError?.fieldErrors?.error ?? apiError?.message ?? 'Failed to update inventory'
}

export function prepareBulkStockUpdates(
  rows: (Omit<StockAdjustment, 'qty'> & { id: number; qty: string; cost: StockCostInput })[],
  summary: ReturnType<typeof indexStockSummary>,
) {
  const complete = rows.filter(row => row.variant_id && row.warehouse_id && row.qty.trim())
  const mixedWarehouses = new Set(complete.map(row => row.warehouse_id)).size > 1
  const duplicateVariants = new Set(complete.map(row => row.variant_id)).size < complete.length
  const missingStock = complete.some(row => row.type === 'set' && !summary.has(row.variant_id))
  const updates = complete.map(({ variant_id, warehouse_id, type, qty, cost }) => {
    const variant = summary.get(variant_id)
    return costedStockUpdate({ variant_id, warehouse_id, type, qty: Number(qty) },
      variant?.warehouse_stocks[warehouse_id] ?? 0, cost, variant?.latest_layer_unit_cost)
  })

  return {
    complete, mixedWarehouses, duplicateVariants, missingStock,
    updates: complete.length > 0 && complete.length === rows.length && !mixedWarehouses
      && !duplicateVariants && !missingStock && updates.every(update => update !== undefined) ? updates : undefined,
  }
}

export interface PendingChange {
  variantId: string
  variantName: string
  productName: string
  currentQty: number
  type: AdjustType
  qty: number
}

/**
 * Compute the preview stock quantity for a given adjustment.
 */
export function computePreview(current: number, type: AdjustType, qty: number): number {
  if (type === 'add') return current + qty
  if (type === 'min') return Math.max(0, current - qty)
  return qty
}

/**
 * Format an adjustment as a display label.
 *
 * @param spaceBeforeSet - whether to insert a space between '=' and the qty
 *   (false → '=N', true → '= N'). Different call-sites use different formats;
 *   callers must pass the flag that matches their original rendering.
 */
export function formatAdjustment(type: AdjustType, qty: number | string, spaceBeforeSet = false): string {
  if (type === 'add') return `+${qty}`
  if (type === 'min') return `−${qty}`
  return spaceBeforeSet ? `= ${qty}` : `=${qty}`
}
