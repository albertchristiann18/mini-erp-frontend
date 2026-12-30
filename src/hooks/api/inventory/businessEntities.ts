import { useMutation, useQuery } from '@tanstack/react-query'
import { useInvalidateEntityViews } from './useInvalidateEntityViews'
import { getBusinessEntities, createBusinessEntity, updateBusinessEntity } from '../../../api/inventory'
import type { BusinessEntity, PaginatedResponse } from '../../../types/inventory'
import { businessEntityKeys } from '../../../lib/inventoryKeys'
import type { ApiError } from '../../../lib/errors'

export const useBusinessEntities = (params?: Record<string, string | number>) =>
  useQuery<PaginatedResponse<BusinessEntity>, ApiError>({
    queryKey: businessEntityKeys.list(params),
    queryFn: () => getBusinessEntities(params),
  })

export const useCreateBusinessEntity = () => {
  const onSuccess = useInvalidateEntityViews()
  return useMutation<BusinessEntity, ApiError, { name: string; brand_id: string }>({ mutationFn: createBusinessEntity, onSuccess })
}

export const useUpdateBusinessEntity = () => {
  const onSuccess = useInvalidateEntityViews()
  return useMutation<BusinessEntity, ApiError, { id: string; data: Partial<{ name: string; is_active: boolean }> }>({
    mutationFn: ({ id, data }) => updateBusinessEntity(id, data),
    onSuccess,
  })
}
