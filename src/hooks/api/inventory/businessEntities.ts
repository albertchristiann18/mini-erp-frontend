import { createCrudHooks } from '../createCrudHooks'
import {
  getBusinessEntities, createBusinessEntity, updateBusinessEntity, deleteBusinessEntity,
} from '../../../api/inventory'
import type { BusinessEntity, PaginatedResponse } from '../../../types/inventory'
import { businessEntityKeys } from '../../../lib/inventoryKeys'

// ─── Business Entities — createCrudHooks ─────────────────────────────────────

const businessEntityHooks = createCrudHooks<
  BusinessEntity, PaginatedResponse<BusinessEntity>,
  { name: string; marketplace_id: string; is_active?: boolean },
  Partial<{ name: string; marketplace_id: string; is_active: boolean }>
>({
  resource: 'business-entities',
  list: (params) => getBusinessEntities(params as Record<string, string | number> | undefined),
  create: (data) => createBusinessEntity(data),
  update: ({ id, data }) => updateBusinessEntity(id, data),
  remove: (id) => deleteBusinessEntity(id),
  keys: businessEntityKeys,
})
export const useBusinessEntities = businessEntityHooks.useList
export const useCreateBusinessEntity = businessEntityHooks.useCreate
export const useUpdateBusinessEntity = businessEntityHooks.useUpdate
export const useDeleteBusinessEntity = businessEntityHooks.useDelete
