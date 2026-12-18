import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fixHeldShopeeOrders, getHeldShopeeOrders, getShopeeIncomeHolds, resolveShopeeIncomeHold, uploadShopeeFile } from '../../api/finance'
import { getMarketplaceConnections } from '../../api/marketplace'
import { useAuth } from '../../contexts/AuthContext'
import { heldShopeeOrderKeys, recapKeys, shopeeIncomeHoldKeys, shopeeUploadChannelKeys } from '../../lib/financeKeys'
import type { ApiError } from '../../lib/errors'
import type { MarketplaceConnection } from '../../types/marketplace'
import type { ShopeeUploadResult } from '../../types/finance'

export const useShopeeUploadChannels = () => {
  const company = useAuth().user?.company_id
  return useQuery<MarketplaceConnection[], ApiError>({
    queryKey: shopeeUploadChannelKeys.list({ company }),
    queryFn: async () => {
      const channels: MarketplaceConnection[] = []
      for (let page = 1; ; page += 1) {
        const response = await getMarketplaceConnections(page)
        channels.push(...response.results.filter(channel => channel.platform === 'SHOPEE' && channel.is_active))
        if (!response.next) return channels
      }
    },
    enabled: !!company,
  })
}

export const useHeldShopeeOrders = (enabled = true) => {
  const company = useAuth().user?.company_id
  return useQuery({ queryKey: heldShopeeOrderKeys.list({ company }), queryFn: getHeldShopeeOrders, enabled: !!company && enabled, staleTime: 0 })
}

export const useShopeeIncomeHolds = () => {
  const company = useAuth().user?.company_id
  return useQuery({ queryKey: shopeeIncomeHoldKeys.list({ company }), queryFn: getShopeeIncomeHolds, enabled: !!company, staleTime: 0 })
}

function useInvalidateShopee() {
  const client = useQueryClient()
  return () => Promise.all([
    client.invalidateQueries({ queryKey: recapKeys.lists() }),
    client.invalidateQueries({ queryKey: heldShopeeOrderKeys.lists() }),
    client.invalidateQueries({ queryKey: shopeeIncomeHoldKeys.lists() }),
  ])
}

export const useUploadShopeeFile = () => {
  const invalidate = useInvalidateShopee()
  return useMutation<ShopeeUploadResult, ApiError, { kind: 'pesanan' | 'penghasilan'; channel: string; file: File }>({ mutationFn: ({ kind, channel, file }) => uploadShopeeFile(kind, channel, file), onSuccess: invalidate })
}
export const useFixHeldShopeeOrders = () => {
  const invalidate = useInvalidateShopee()
  return useMutation<{ created: number; warnings?: string[] }, ApiError, { sku: string; product: string }>({ mutationFn: fixHeldShopeeOrders, onSuccess: invalidate })
}
export const useResolveShopeeIncomeHold = () => {
  const invalidate = useInvalidateShopee()
  return useMutation<{ id: string; resolved: boolean }, ApiError, { id: string; reason: string; category?: string }>({ mutationFn: ({ id, ...payload }) => resolveShopeeIncomeHold(id, payload), onSuccess: invalidate })
}
