import { useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { Badge } from '../../components/ui/badge'
import { Button } from '../../components/ui/button'
import { Input } from '../../components/ui/input'
import { useAuth } from '../../contexts/AuthContext'
import { useHeldShopeeOrders, useShopeeUploadChannels, useUploadShopeeFile } from '../../hooks/api/useShopeeUploads'
import { ShopeeIncomeHolds } from './ShopeeIncomeHolds'
import { SkippedShopeeOrders } from './SkippedShopeeOrders'

export default function ShopeeUploadsPage() {
  const { user } = useAuth()
  const allowed = user?.role === 'admin' || user?.role === 'finance'
  const channels = useShopeeUploadChannels()
  const held = useHeldShopeeOrders(allowed)
  const upload = useUploadShopeeFile()
  const [channel, setChannel] = useState('')
  const [orders, setOrders] = useState<File>()
  const [income, setIncome] = useState<File>()
  const [orderHeld, setOrderHeld] = useState(0)
  if (!allowed) return <Navigate to="/finance/recap" replace />

  const handleUpload = async (kind: 'pesanan' | 'penghasilan', file?: File) => {
    if (!file) return
    const result = await upload.mutateAsync({ kind, channel, file }).catch(() => undefined)
    if (result) setOrderHeld(kind === 'pesanan' ? result.held : 0)
  }
  const error = upload.error
  const busy = upload.isPending
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Shopee uploads</h1>
      {(!!held.data?.count || orderHeld > 0) && (
        <Button asChild variant="outline"><Link to="/finance/shopee-uploads/fix">Fix held orders</Link></Button>
      )}
      {channels.isLoading && <p>Loading channels...</p>}
      {channels.isError && <p>Could not load channels. <Button onClick={() => channels.refetch()}>Retry</Button></p>}
      {channels.data?.length === 0 && <p>No active Shopee channels.</p>}
      <label>Channel
        <select value={channel} disabled={busy} onChange={event => setChannel(event.target.value)}>
          <option value="">Select a channel</option>
          {channels.data?.map(item => <option key={item.id} value={item.id}>{item.display_name}</option>)}
        </select>
      </label>
      <div>
        <label>Data Pesanan file <Input type="file" accept=".xlsx" disabled={busy} onChange={event => setOrders(event.target.files?.[0])} /></label>
        <Button disabled={!channel || !orders || busy} onClick={() => handleUpload('pesanan', orders)}>Upload Data Pesanan</Button>
      </div>
      <div>
        <label>Data Penghasilan file <Input type="file" accept=".xlsx" disabled={busy} onChange={event => setIncome(event.target.files?.[0])} /></label>
        <Button disabled={!channel || !income || busy} onClick={() => handleUpload('penghasilan', income)}>Upload Data Penghasilan</Button>
      </div>
      {error && (
        <div role="alert">
          <p>{error.message}</p>
          {Object.entries(error.fieldErrors ?? {}).map(([field, message]) => (
            <p key={field}>{field === 'rejected_reason' && message === 'conflicting_correction' ? 'This export contains a conflicting correction. Check the earlier upload.' : message}</p>
          ))}
        </div>
      )}
      <div role="status">
        {upload.data?.status && (
          <Badge variant={upload.data.status === 'COMPLETE' ? 'success' : 'warning'}>
            {upload.data.status === 'COMPLETE' ? 'All orders imported' : 'File not fully imported'}
          </Badge>
        )}
      </div>
      {upload.data && (
        <div>
          <p>Created: {upload.data.created}</p>
          <p>Updated: {upload.data.updated}</p>
          <p>Held: {upload.data.held}</p>
          <p>Mismatches: {upload.data.mismatches}</p>
          {upload.data.status && (
            <>
              <p>Skipped: {upload.data.skipped?.length ?? 0}</p>
              <SkippedShopeeOrders orders={upload.data.skipped ?? []} note="Fix the cause, then upload the file again" />
            </>
          )}
          {upload.data.warnings?.map((warning, index) => <p key={index}>{warning}</p>)}
        </div>
      )}
      <ShopeeIncomeHolds admin={user?.role === 'admin'} />
    </div>
  )
}
