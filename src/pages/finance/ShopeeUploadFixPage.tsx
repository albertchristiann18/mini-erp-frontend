import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { Button } from '../../components/ui/button'
import { useAuth } from '../../contexts/AuthContext'
import { useHeldShopeeOrders, useShopeeUploadChannels } from '../../hooks/api/useShopeeUploads'
import { ShopeeSkuPicker } from './ShopeeSkuPicker'
import { SkippedShopeeOrders } from './SkippedShopeeOrders'
import type { SkippedShopeeOrder } from '../../types/finance'

export default function ShopeeUploadFixPage() {
  const { user } = useAuth()
  const allowed = user?.role === 'admin' || user?.role === 'finance'
  const holds = useHeldShopeeOrders(allowed)
  const [sku, setSku] = useState('')
  const [warnings, setWarnings] = useState<string[]>([])
  const [skipped, setSkipped] = useState<SkippedShopeeOrder[]>([])
  const [refreshing, setRefreshing] = useState(false)
  const [refreshFailed, setRefreshFailed] = useState(false)
  const [status, setStatus] = useState('')
  const [mapped, setMapped] = useState(false)
  const channels = useShopeeUploadChannels()
  if (!allowed) return <Navigate to="/finance/recap" replace />
  const skus = [...new Set(holds.data?.results.flatMap(order => order.unresolved_skus) ?? [])]

  const refreshAfterFix = async (fixSkipped: SkippedShopeeOrder[]) => {
    setRefreshing(true)
    setRefreshFailed(false)
    const result = await holds.refetch()
    setRefreshing(false)
    if (result.isError) {
      setRefreshFailed(true)
      return
    }
    const unresolved = result.data?.results.some(order => order.unresolved_skus.includes(sku))
    // Skipped orders stay held, so the picker must not stay open over the list that says why.
    if (unresolved && !fixSkipped.length) {
      setStatus('Some orders still need a match. Choose an eligible variant or review the held orders.')
    } else {
      if (!unresolved) setMapped(true)
      setStatus('')
      setSku('')
    }
  }
  return <div className="space-y-4">
    <h1 className="text-2xl font-semibold">Fix held orders</h1>
    {holds.isLoading && <p>Loading held orders...</p>}
    {holds.isError && <p>Could not load held orders. <Button onClick={() => holds.refetch()}>Retry</Button></p>}
    {holds.data?.count === 0 && <p>No held orders.</p>}
    {skus.map(item => <section key={item} className="space-y-2">
      <h2>{item}</h2>
      {holds.data?.results.filter(order => order.unresolved_skus.includes(item)).map(order => <p key={`${order.channel}:${order.order_number}`}>{order.order_number} — {channels.data?.find(channel => channel.id === order.channel)?.display_name ?? order.channel}</p>)}
      <Button onClick={() => setSku(item)}>Fix {item}</Button>
    </section>)}
    {holds.data?.results.filter(order => !order.unresolved_skus.length).map(order => <p key={`${order.channel}:${order.order_number}`}>
      {order.order_number} — {order.channel}: No unmapped SKU remains. Check the order and upload it again.
    </p>)}
    {warnings.map((warning, index) => <p key={index}>{warning}</p>)}
    <SkippedShopeeOrders orders={skipped} note="These orders are still held" />
    {mapped && <p>Correct the SKU in Shopee to prevent future holds.</p>}
    {sku && <ShopeeSkuPicker sku={sku} status={status} refreshing={refreshing || refreshFailed} onRetry={refreshFailed ? () => refreshAfterFix(skipped) : undefined} onClose={() => { setSku(''); setStatus(''); setRefreshFailed(false) }} onFixed={result => { setWarnings(result.warnings ?? []); setSkipped(result.skipped); refreshAfterFix(result.skipped) }} />}
  </div>
}
