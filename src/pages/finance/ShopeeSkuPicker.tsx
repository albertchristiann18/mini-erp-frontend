import { useId, useState } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../../components/ui/dialog'
import { Button } from '../../components/ui/button'
import { Input } from '../../components/ui/input'
import { useVariantSearch } from '../../hooks/api/inventory'
import { useFixHeldShopeeOrders } from '../../hooks/api/useShopeeUploads'
import type { HeldShopeeFixResult } from '../../types/finance'

export function ShopeeSkuPicker({ sku, onClose, onFixed, status, refreshing, onRetry }: { sku: string; onClose: () => void; onFixed: (result: HeldShopeeFixResult) => void; status?: string; refreshing: boolean; onRetry?: () => void }) {
  const description = useId()
  const [search, setSearch] = useState('')
  const variants = useVariantSearch({ search, page_size: 10 }, !!search.trim())
  const fix = useFixHeldShopeeOrders()
  const pending = fix.isPending || (refreshing && !onRetry)
  return <Dialog open onOpenChange={open => { if (!open && !pending) onClose() }}>
    <DialogContent aria-describedby={description}>
      <DialogHeader>
        <DialogTitle>Pick product for {sku}</DialogTitle>
        <p id={description}>Select a matching product variant.</p>
      </DialogHeader>
      <p>{sku}</p>
      {status && <p role="status">{status}</p>}
      {onRetry && <p role="alert">Could not refresh held orders. <Button onClick={onRetry}>Retry refresh</Button></p>}
      {pending && <p role="status">Updating held orders...</p>}
      <label htmlFor="variant-search">Search variants</label>
      <Input id="variant-search" value={search} disabled={fix.isPending || refreshing} onChange={event => setSearch(event.target.value)} />
      {variants.isFetching && <p>Searching...</p>}
      {variants.isError && <p>Could not search variants. <Button onClick={() => variants.refetch()}>Retry</Button></p>}
      {search && variants.isSuccess && !variants.data.results.length && <p>No variants found.</p>}
      {variants.data?.results.map(variant => (
        <Button key={variant.id} variant="outline" disabled={fix.isPending || refreshing} onClick={() => fix.mutate(
          { sku, product: variant.id },
          { onSuccess: onFixed },
        )}>
          {variant.sku_variant_code} — {variant.name} ({variant.product_name})
        </Button>
      ))}
      {fix.isError && (
        <div role="alert">
          <p>{fix.error.message}</p>
          {Object.entries(fix.error.fieldErrors ?? {}).map(([field, message]) => <p key={field}>{message}</p>)}
        </div>
      )}
    </DialogContent>
  </Dialog>
}
