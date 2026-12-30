import { useMutation, useQuery } from '@tanstack/react-query'
import { useInvalidateEntityViews } from './useInvalidateEntityViews'
import { getBrands, createBrand, updateBrand } from '../../../api/inventory'
import type { Brand, PaginatedResponse } from '../../../types/inventory'
import { brandKeys } from '../../../lib/inventoryKeys'
import type { ApiError } from '../../../lib/errors'

export const useBrands = (params?: Record<string, string | number>) =>
  useQuery<PaginatedResponse<Brand>, ApiError>({
    queryKey: brandKeys.list(params),
    queryFn: () => getBrands(params),
  })

export const useCreateBrand = () => {
  const onSuccess = useInvalidateEntityViews(brandKeys)
  return useMutation({ mutationFn: createBrand, onSuccess })
}

export const useUpdateBrand = () => {
  const onSuccess = useInvalidateEntityViews(brandKeys)
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<{ name: string; is_active: boolean }> }) => updateBrand(id, data),
    onSuccess,
  })
}
