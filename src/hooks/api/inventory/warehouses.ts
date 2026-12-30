import { useQuery } from '@tanstack/react-query'
import { createCrudHooks } from '../createCrudHooks'
import { getAllPages, getWarehouses, createWarehouse, updateWarehouse, deleteWarehouse } from '../../../api/inventory'
import type { Warehouse, PaginatedResponse } from '../../../types/inventory'
import { useAuth } from '../../../contexts/AuthContext'
import { warehouseKeys } from '../../../lib/inventoryKeys'

/** staleTime for reference data (categories, warehouses, suppliers, etc.) — 10 min */
const STALE_REFERENCE = 1000 * 60 * 10

// ─── Warehouses — createCrudHooks (simple CRUD) ───────────────────────────────

const warehouseHooks = createCrudHooks<Warehouse, PaginatedResponse<Warehouse>, unknown, unknown>({
  resource: 'warehouses',
  list: (params) => getWarehouses(params as Record<string, string | number> | undefined),
  create: (data) => createWarehouse(data),
  update: ({ id, data }) => updateWarehouse(id, data),
  remove: (id) => deleteWarehouse(id),
  keys: warehouseKeys,
})

// staleTime override on useWarehouses — also needs auth company_id in key for cache isolation
export function useWarehouses(page?: number, pageSize = 20, includeInactive = false) {
  const { user } = useAuth()
  const params: Record<string, string | number> = {
    ...(page && { page, page_size: pageSize }), ...(includeInactive && { include_inactive: 'true' }),
  }
  return useQuery({
    queryKey: [...warehouseKeys.list(params), user?.company_id ?? null],
    // Pickers name no page and need every warehouse.
    queryFn: () => page ? getWarehouses(params) : getAllPages(getWarehouses, params),
    staleTime: STALE_REFERENCE,
  })
}
export const useCreateWarehouse = warehouseHooks.useCreate
export const useUpdateWarehouse = warehouseHooks.useUpdate
