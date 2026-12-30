import { http } from '../lib/http'
import type { StockAdjustment } from '../types/inventory'
import type { AvgSalesResult, Product, ProductVariant, ProductVariantStock, Warehouse, StockMovement, StockClosingRow, Category, PaginatedResponse, InventorySummaryResponse, Supplier, ProductSupplier, Brand, BusinessEntity } from '../types/inventory'

export const getCategories = (params?: Record<string, string | number>): Promise<PaginatedResponse<Category>> =>
  http.get<PaginatedResponse<Category>>('/category/', { params })

/** Follows `next` to the last page, for lists that must be complete: these endpoints ignore page_size. */
export async function getAllPages<T>(
  getPage: (params: Record<string, string | number>) => Promise<PaginatedResponse<T>>,
  params?: Record<string, string | number>,
): Promise<PaginatedResponse<T>> {
  const results: T[] = []
  for (let page = 1; ; page += 1) {
    const response = await getPage({ ...params, page })
    results.push(...response.results)
    if (!response.next) return { ...response, results }
  }
}

export const createCategory = (data: unknown): Promise<Category> =>
  http.post<Category>('/category/', data)

export const updateCategory = (id: string, data: unknown): Promise<Category> =>
  http.patch<Category>(`/category/${id}/`, data)

export const deleteCategory = (id: string): Promise<unknown> =>
  http.delete(`/category/${id}/`)

export const getProducts = (params?: Record<string, string | number>): Promise<PaginatedResponse<Product>> =>
  http.get<PaginatedResponse<Product>>('/product/', { params })

export const getProductVariantStocks = (params?: Record<string, string | number>): Promise<PaginatedResponse<ProductVariantStock>> =>
  http.get<PaginatedResponse<ProductVariantStock>>('/product-variants/', { params })

export interface CreatedProductVariant {
  id: string
  name: string
  sku_variant_code: string
}

export interface CreatedProduct {
  id: string
  name: string
  sku_code: string
  variants: CreatedProductVariant[]
}

export const createProduct = (data: unknown): Promise<CreatedProduct> =>
  http.post<CreatedProduct>('/product/', data)

export const updateProduct = (id: string, data: unknown): Promise<unknown> =>
  http.patch(`/product/${id}/`, data)

export const createMirror = (productId: string, businessEntity: string): Promise<unknown> =>
  http.post(`/product/${productId}/mirrors/`, { business_entity: businessEntity })

export const setMirrorActive = (mirrorId: string, isActive: boolean): Promise<unknown> =>
  http.patch(`/product/${mirrorId}/mirror/`, { is_active: isActive })

export const getProductVariants = (params?: Record<string, string | number>): Promise<PaginatedResponse<ProductVariant>> =>
  http.get<PaginatedResponse<ProductVariant>>('/product-variants/', { params })

export const getWarehouses = (params?: Record<string, string | number>): Promise<PaginatedResponse<Warehouse>> =>
  http.get<PaginatedResponse<Warehouse>>('/warehouse/', { params })

export const createWarehouse = (data: unknown): Promise<Warehouse> =>
  http.post<Warehouse>('/warehouse/', data)

export const updateWarehouse = (id: string, data: unknown): Promise<Warehouse> =>
  http.patch<Warehouse>(`/warehouse/${id}/`, data)

export const deleteWarehouse = (id: string): Promise<unknown> =>
  http.delete(`/warehouse/${id}/`)

export const getStockMovements = (params?: Record<string, string | number>): Promise<PaginatedResponse<StockMovement>> =>
  http.get<PaginatedResponse<StockMovement>>('/stock-movements/', { params })

export const getStockClosingReport = (month: string, warehouseId: string): Promise<StockClosingRow[]> =>
  http.get<StockClosingRow[]>('/stock-movements/closing/', {
    params: warehouseId ? { month, warehouse: warehouseId } : { month },
  })

export const getMasterCategories = (): Promise<Array<{key: string; label: string; shopee_id: number; tiktok_id: string}>> =>
  http.get<Array<{key: string; label: string; shopee_id: number; tiktok_id: string}>>('/master-categories/')

export const uploadProductPhoto = (productId: string, image: File): Promise<{id: string; image_url: string; order: number; is_primary: boolean}> => {
  const form = new FormData()
  form.append('image', image)
  return http.post<{id: string; image_url: string; order: number; is_primary: boolean}>(`/product/${productId}/photos/`, form, {
    headers: { 'Content-Type': 'multipart/form-data' }
  })
}

export const uploadVariantPhoto = (productId: string, variantId: string, image: File): Promise<{ photo_url: string }> => {
  const form = new FormData()
  form.append('image', image)
  return http.post<{ photo_url: string }>(
    `/product/${productId}/variants/${variantId}/photo/`,
    form,
    { headers: { 'Content-Type': 'multipart/form-data' } },
  )
}

export const deleteVariantPhoto = (productId: string, variantId: string): Promise<unknown> =>
  http.delete(`/product/${productId}/variants/${variantId}/photo/`)

export const deleteProductPhoto = (productId: string, photoId: string): Promise<unknown> =>
  http.delete(`/product/${productId}/photos/${photoId}/`)

export const reorderProductPhotos = (productId: string, photoIds: string[]): Promise<unknown> =>
  http.patch(`/product/${productId}/photos/${photoIds[0]}/reorder/`, { photo_ids: photoIds })

export interface BulkCreateResult {
  created: number
  errors: string[]
}

export const bulkCreateProducts = (data: unknown[]): Promise<BulkCreateResult> =>
  http.post<BulkCreateResult>('/product/bulk_create/', data)

export interface BulkUpdateResult {
  summary: {
    successful: number
    failed: number
  }
}

export const adjustStock = (updates: StockAdjustment[]): Promise<BulkUpdateResult> =>
  http.post<BulkUpdateResult>('/inventory/adjust-costed/', updates)

// The ids travel in the address, which servers limit to a few thousand characters.
const AVG_SALES_BATCH = 100

export const getAvgSales = async (variantIds: string[], days: number): Promise<AvgSalesResult> => {
  const requests: Promise<AvgSalesResult>[] = []
  for (let start = 0; start < variantIds.length; start += AVG_SALES_BATCH) {
    requests.push(http.get<AvgSalesResult>('/avg-sales/', {
      params: { variant_ids: variantIds.slice(start, start + AVG_SALES_BATCH).join(','), days },
    }))
  }
  const batches = await Promise.all(requests)
  return { ...batches[0], results: batches.flatMap(batch => batch.results) }
}

export const getInventorySummary = (): Promise<InventorySummaryResponse> =>
  http.get<InventorySummaryResponse>('/inventory-summary/')

export const updateVariantPrice = (productId: string, variantId: string, basePrice: number): Promise<{ id: string; base_price: number }> =>
  http.patch<{ id: string; base_price: number }>(
    `/product/${productId}/update_variant_price/${variantId}/`,
    { base_price: basePrice }
  )

export const getSuppliers = (params?: Record<string, string | number>): Promise<PaginatedResponse<Supplier>> =>
  http.get<PaginatedResponse<Supplier>>('/suppliers/', { params })

export const createSupplier = (data: unknown): Promise<Supplier> =>
  http.post<Supplier>('/suppliers/', data)

export const updateSupplier = (id: string, data: unknown): Promise<Supplier> =>
  http.patch<Supplier>(`/suppliers/${id}/`, data)

export const deleteSupplier = (id: string): Promise<unknown> =>
  http.delete(`/suppliers/${id}/`)

export interface SaveVariantItem {
  id?: string
  variant_values: Record<string, string>
  sku_variant_code: string
  base_price: number
}

export interface SaveVariantsPayload {
  variant_options: Record<string, string[]>
  variants: SaveVariantItem[]
}

export interface SaveVariantsResult {
  product_id: string
  created: number
  updated: number
  deactivated: string[]
  kept_with_stock: string[]
}

export const saveVariants = (productId: string, data: SaveVariantsPayload): Promise<SaveVariantsResult> =>
  http.post<SaveVariantsResult>(`/product/${productId}/save_variants/`, data)

export const getProductSuppliers = (params?: Record<string, string | number>): Promise<PaginatedResponse<ProductSupplier>> =>
  http.get<PaginatedResponse<ProductSupplier>>('/product-suppliers/', { params })

export const createProductSupplier = (data: { product_id: string; supplier_id: string; supplier_link?: string | null }): Promise<ProductSupplier> =>
  http.post<ProductSupplier>('/product-suppliers/', data)

export const deleteProductSupplier = (id: string): Promise<unknown> =>
  http.delete(`/product-suppliers/${id}/`)

export const updateProductSupplier = (id: string, data: { supplier_link: string | null }): Promise<ProductSupplier> =>
  http.patch<ProductSupplier>(`/product-suppliers/${id}/`, data)

// Brands: the path name is historical.
export const getBrands = (params?: Record<string, string | number>): Promise<PaginatedResponse<Brand>> =>
  http.get<PaginatedResponse<Brand>>('/business-entities/', { params })

export const createBrand = (data: { name: string; is_active?: boolean }): Promise<Brand> =>
  http.post<Brand>('/business-entities/', data)

export const updateBrand = (id: string, data: Partial<{ name: string; is_active: boolean }>): Promise<Brand> =>
  http.patch<Brand>(`/business-entities/${id}/`, data)

export const getBusinessEntities = (params?: Record<string, string | number>): Promise<PaginatedResponse<BusinessEntity>> =>
  http.get<PaginatedResponse<BusinessEntity>>('/legal-entities/', { params })

export const createBusinessEntity = (data: { name: string; brand_id: string }): Promise<BusinessEntity> =>
  http.post<BusinessEntity>('/legal-entities/', data)

export const updateBusinessEntity = (id: string, data: Partial<{ name: string; is_active: boolean }>): Promise<BusinessEntity> =>
  http.patch<BusinessEntity>(`/legal-entities/${id}/`, data)

export interface ReconcileRow {
  sku: string
  variant_id?: string
  before?: number
  after?: number
  delta?: number
  qty?: number
  product_name?: string
  variant_name?: string
}

export interface ReconcileResult {
  reconciled: ReconcileRow[]
  skipped: ReconcileRow[]
  not_found: Array<{sku: string; file_product_name: string; file_variant_name: string}>
  errors: string[]
  summary: {
    total: number
    reconciled: number
    skipped: number
    not_found: number
  }
  dry_run: boolean
}

export const marketplaceReconcileStock = (formData: FormData): Promise<ReconcileResult> =>
  http.post<ReconcileResult>('/inventory/marketplace_reconcile/', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })

export interface DimensionImageResult {
  id: string
  dim_key: string
  dim_value: string
  photo_url: string | null
}

export const uploadDimensionImage = (
  productId: string,
  dimKey: string,
  dimValue: string,
  photo: File,
): Promise<DimensionImageResult> => {
  const form = new FormData()
  form.append('dim_key', dimKey)
  form.append('dim_value', dimValue)
  form.append('photo', photo)
  return http.post<DimensionImageResult>(
    `/product/${productId}/dimension-image/`,
    form,
    { headers: { 'Content-Type': 'multipart/form-data' } },
  )
}

export const deleteDimensionImage = (
  productId: string,
  dimKey: string,
  dimValue: string,
): Promise<void> =>
  http.delete<void>(`/product/${productId}/dimension-image/`, {
    data: { dim_key: dimKey, dim_value: dimValue },
  })
