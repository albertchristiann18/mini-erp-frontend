/**
 * productDetailHelpers — pure helpers for ProductDetailPage.
 *
 * getDimLabel: resolves a dimension value label from a dimension object.
 * fmtNum: formats a number for Indonesian locale display.
 * buildDims: builds VariantDimension[] from a product's variant_options record,
 * ordered dim1_key, unknown names (record order), dim2_key (JSON order is not kept by the server).
 */
import type { VariantDimension } from '../../types/inventory'

export function getDimLabel(dim: VariantDimension, valueId: string | undefined): string {
  if (!valueId) return '—'
  return dim.values.find(v => v.id === valueId)?.label ?? valueId
}

export function fmtNum(n: number | undefined | null): string {
  return (n ?? 0).toLocaleString('id-ID')
}

/** Sort rank of a variation name: unknown (e.g. renamed) names sit between dim1Key and dim2Key. */
export function dimRank(dim1Key?: string, dim2Key?: string) {
  return (name: string) => (name && name === dim1Key ? 0 : name && name === dim2Key ? 2 : 1)
}

export function buildDims(
  rawOpts: Record<string, string[]> | undefined,
  dim1Key?: string,
  dim2Key?: string,
): VariantDimension[] {
  if (!rawOpts) return []
  const rank = dimRank(dim1Key, dim2Key)
  return Object.entries(rawOpts).sort(([a], [b]) => rank(a) - rank(b)).map(([name, values], idx) => ({
    id: name,
    name,
    order: idx + 1,
    values: Array.isArray(values) ? values.map(v => ({ id: v, label: v })) : [],
  }))
}
