/**
 * Shared types for the inventory hooks layer.
 * Lives in hooks/inventory/ so hook files can import without crossing the
 * shared↛pages boundary (pages/inventory/types was the old location).
 */

export type VariantRow = {
  id?: string
  variantValues: Record<string, string>
  sku_variant_code: string
  /** The user typed the code, so saving must not replace it. */
  skuTyped?: boolean
  base_price: number
  current_cogs: number
  total_available_qty: number
  hasStock: boolean
  removed: boolean
  /** Removed only because Variasi 2 got its first options; comes back if they all go. */
  droppedForDim2?: boolean
  photoUrl: string | null
  pendingPhoto: File | null
}
