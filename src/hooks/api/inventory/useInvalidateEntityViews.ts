import { useQueryClient } from '@tanstack/react-query'
import { financeScopeKeys, pnlChannelKeys, shopeeUploadChannelKeys } from '../../../lib/financeKeys'
import { businessEntityKeys } from '../../../lib/inventoryKeys'
import { marketplaceConnectionKeys } from '../../../lib/marketplaceKeys'
import type { QueryKeyFactory } from '../../../lib/queryKeys'

/**
 * Refreshes what a brand or business entity write changes: the entity list (it shows brand names),
 * the scope list and every sales channel list. `own` adds the written resource's keys.
 */
export function useInvalidateEntityViews(...own: QueryKeyFactory[]) {
  const qc = useQueryClient()
  // Not awaited, so the caller's success feedback does not wait for the refetches.
  return () => {
    for (const keys of [...own, businessEntityKeys, financeScopeKeys, marketplaceConnectionKeys, pnlChannelKeys, shopeeUploadChannelKeys]) {
      qc.invalidateQueries({ queryKey: keys.all() })
    }
  }
}
