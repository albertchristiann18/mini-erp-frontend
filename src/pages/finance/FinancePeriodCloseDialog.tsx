import { useEffect, useRef, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Button } from '../../components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../../components/ui/dialog'
import { Input } from '../../components/ui/input'
import { ErrorState, Loading } from '../../components/ui/queryPrimitives'
import { useCloseFinancePeriod, useFinancePeriodCloseCheck, useUploadShopeeSaldo } from '../../hooks/api/useFinancePeriodClose'
import { useFinanceCashAccounts } from '../../hooks/api/useRecap'
import { usePnlChannels } from '../../hooks/api/usePnlReports'
import { channelName, jakartaDateTime } from '../../hooks/finance/financePeriod'
import type { ApiError } from '../../lib/errors'
import type { FinanceCashAccount, FinancePeriodCloseCheck, FinanceScope } from '../../types/finance'

const amountSchema = z.string().min(1, 'Statement balance is required.')
  .regex(/^-?\d{1,16}(\.\d{1,2})?$/, 'Enter a signed amount with up to 16 whole digits and two decimal places.')
const schema = z.object({ balances: z.record(z.string(), amountSchema) })
type Fields = z.infer<typeof schema>

function cents(value: string) {
  const negative = value.startsWith('-')
  const [whole, fraction = ''] = value.replace(/^-/, '').split('.')
  const result = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'))
  return negative ? -result : result
}

interface FinancePeriodCloseDialogProps {
  scope: FinanceScope
  period: string
  cutoff?: string
  onClose: () => void
}

interface CloseFormProps extends FinancePeriodCloseDialogProps {
  data: FinancePeriodCloseCheck
  accounts: FinanceCashAccount[]
  refresh: () => Promise<FinancePeriodCloseCheck | undefined>
  checking: boolean
  checkError: ApiError | null
  accountsReady: boolean
  setBusy: (busy: boolean) => void
}

function CloseForm({ scope, period, cutoff, onClose, data, accounts, refresh, checking, checkError, accountsReady, setBusy }: CloseFormProps) {
  const close = useCloseFinancePeriod()
  const upload = useUploadShopeeSaldo()
  const channels = usePnlChannels(true)
  const [channel, setChannel] = useState('')
  const [file, setFile] = useState<File>()
  const [uploadError, setUploadError] = useState('')
  const [uploading, setUploading] = useState(false)
  const [uploadAccount, setUploadAccount] = useState('')
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState<{ message: string; onBalance: boolean }>()
  const errorRef = useRef<HTMLParagraphElement>(null)
  const { register, control, setValue, setFocus, handleSubmit, formState: { errors } } = useForm<Fields>({
    resolver: zodResolver(schema),
    defaultValues: { balances: Object.fromEntries(data.accounts.map(account => [account.id, account.prefill ?? ''])) },
    shouldUnregister: true,
    mode: 'onBlur',
  })
  const balances = useWatch({ control, name: 'balances' })
  const validBalances = data.accounts.every(account => amountSchema.safeParse(balances?.[account.id] ?? '').success)
  const eligibleChannels = (channels.data ?? []).filter(item => item.platform === 'SHOPEE' && item.is_active && item.business_entity_id === scope.slice(7)
    && item.cash_account_id && data.accounts.some(account => account.id === item.cash_account_id))
  useEffect(() => {
    if (!error) return
    if (error.onBalance) setFocus(`balances.${data.accounts[0].id}`)
    else errorRef.current?.focus()
    // Only a new failure moves focus, not a refreshed close check.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [error])
  async function refreshAndApply(accountId: string) {
    const refreshed = await refresh()
    if (!refreshed) throw new Error('Could not refresh the close check.')
    const account = refreshed.accounts.find(item => item.id === accountId)
    if (account?.prefill_source === 'saldo_saya' && account.prefill !== null) {
      setValue(`balances.${account.id}`, account.prefill, { shouldValidate: true })
    }
    setUploadAccount('')
    setConfirming(false)
  }
  async function retryCheck() {
    if (uploading || checking || close.isPending) return
    setBusy(true)
    try {
      await refreshAndApply(uploadAccount)
      setUploadError('')
    } catch {
      // The close check error remains visible for another retry.
    } finally {
      setBusy(false)
    }
  }
  async function uploadSaldo() {
    const selected = eligibleChannels.find(item => item.id === channel)
    if (!file || !selected?.cash_account_id || uploading || checking || close.isPending) return
    setUploadError('')
    setUploading(true)
    setUploadAccount(selected.cash_account_id)
    setBusy(true)
    let uploaded = false
    try {
      await upload.mutateAsync({ channel, file })
      uploaded = true
      await refreshAndApply(selected.cash_account_id)
    } catch (failure) {
      const apiError = failure as ApiError
      if (!uploaded) {
        setUploadError([apiError.message, ...Object.values(apiError.fieldErrors ?? {})].join(' '))
        setUploadAccount('')
      }
    } finally {
      setUploading(false)
      setBusy(false)
    }
  }
  async function submit(values: Fields) {
    if (uploading || uploadAccount || checking || !accountsReady || close.isPending || !validBalances || data.blockers.length > 0) return
    if (data.empty && !confirming) {
      setConfirming(true)
      return
    }
    setError(undefined)
    setBusy(true)
    try {
      await close.mutateAsync({
        entity: scope.slice(7), period, confirm_empty: data.empty,
        statement_balances: data.accounts.map(account => ({ account: account.id, amount: values.balances[account.id] })),
      })
      onClose()
    } catch (failure) {
      const apiError = failure as ApiError
      setError({
        message: [apiError.message, ...Object.values(apiError.fieldErrors ?? {})].join(' '),
        onBalance: !!apiError.fieldErrors?.statement_balances && data.accounts.length > 0,
      })
    } finally {
      setBusy(false)
    }
  }
  return (
    <form className="grid gap-3" onSubmit={handleSubmit(submit)}>
      {cutoff && <p>Balance at {jakartaDateTime(cutoff)} WIB</p>}
      {data.blockers.map(blocker => <p key={`${blocker.code}:${blocker.id}`} role="alert">{blocker.code === 'held_order' ? 'Resolve held order' : 'Resolve held income'}: {blocker.id}</p>)}
      {data.warnings.map((warning, index) => warning.code === 'stock_received_after_sale' ? <p key={index}>{`Warning: order ${String(warning.order_number)}, confirmed ${jakartaDateTime(String(warning.confirmed_at))} WIB, used stock received after the sale date: ${Array.isArray(warning.products) ? warning.products.join(', ') : ''}.`}</p> : <p key={index}>Warning: {warning.code.replaceAll('_', ' ')} — {Object.entries(warning).filter(([key]) => key !== 'code').map(([key, value]) => {
        const labels: Record<string, string> = { channel: 'Channel', latest: 'Data through', days: 'Days', order: 'Order ID', order_number: 'Order number', confirmed_at: 'Confirmed at', products: 'Products', id: 'Transaction ID', cash_account: 'Cash account', expected_amount: 'Expected amount' }
        const display = key === 'channel' && typeof value === 'string' ? channelName(value, channels.data)
          : key === 'cash_account' && typeof value === 'string' ? accounts.find(account => account.id === value)?.name ?? value
            : Array.isArray(value) ? value.join(', ') : String(value ?? 'none')
        return `${labels[key] ?? key}: ${display}`
      }).join(' · ')}</p>)}
      {channels.isLoading && <p>Loading channels…</p>}
      {(checkError || (uploadAccount && !uploading)) && <div role="alert"><p>{checkError?.message ?? 'Refresh the uploaded balance to continue.'}</p><Button type="button" disabled={uploading || checking || close.isPending} onClick={retryCheck}>Retry</Button></div>}
      {channels.isError && <p role="alert">Could not load channels. <Button type="button" onClick={() => channels.refetch()}>Retry</Button></p>}
      {!channels.isLoading && !channels.isError && eligibleChannels.length === 0 && <p>No eligible Shopee channels.</p>}
      {eligibleChannels.length > 0 && <>
        <label>Channel <select value={channel} onChange={event => setChannel(event.target.value)}>
          <option value="">Select a channel</option>
          {eligibleChannels.map(item => <option key={item.id} value={item.id}>{item.display_name}</option>)}
        </select></label>
        <label>Saldo Saya file <Input type="file" accept=".xlsx" onChange={event => setFile(event.target.files?.[0])} /></label>
        <Button type="button" disabled={!channel || !file || uploading || !!uploadAccount || checking || close.isPending} onClick={uploadSaldo}>{uploading ? 'Uploading…' : 'Upload Saldo Saya'}</Button>
      </>}
      {uploadError && <p role="alert">{uploadError}</p>}
      {data.accounts.map(account => {
        const amount = balances?.[account.id] ?? ''
        const mismatch = amountSchema.safeParse(amount).success && cents(amount) !== cents(account.closing)
        return <div key={account.id} className="grid gap-1">
          <label className="grid gap-1">
            Statement balance — {accounts.find(item => item.id === account.id)?.name ?? account.id}
            <Input aria-required="true" readOnly={account.id === uploadAccount} defaultValue={account.prefill ?? ''} {...register(`balances.${account.id}`, { onChange: () => setConfirming(false) })} />
          </label>
          {account.prefill !== null && <span>Check against app</span>}
          {errors.balances?.[account.id] && <p role="alert">{errors.balances[account.id]?.message}</p>}
          {mismatch && <p>Statement balance differs from closing balance {account.closing}.</p>}
        </div>
      })}
      {confirming && <p>This is an empty period. Confirm closing it.</p>}
      {error && <p ref={errorRef} tabIndex={-1} role="alert">{error.message}</p>}
      <Button type="submit" disabled={close.isPending || uploading || !!uploadAccount || checking || !accountsReady || !validBalances || data.blockers.length > 0}>{close.isPending ? 'Closing…' : confirming ? 'Confirm close' : 'Close period'}</Button>
    </form>
  )
}

export function FinancePeriodCloseDialog({ scope, period, cutoff, onClose }: FinancePeriodCloseDialogProps) {
  const [busy, setBusy] = useState(false)
  const check = useFinancePeriodCloseCheck(scope, period)
  const accounts = useFinanceCashAccounts(scope.slice(7), true)
  const missingAccount = check.data?.accounts.some(account => !accounts.data?.some(item => item.id === account.id)) ?? false
  const accountsReady = !!accounts.data && !accounts.isError && !accounts.isFetching && !missingAccount && !check.isError
  return (
    <Dialog open onOpenChange={open => { if (!open && !busy) onClose() }}>
      <DialogContent aria-describedby={undefined} className="max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Close period</DialogTitle></DialogHeader>
        {check.isLoading && <Loading />}
        {check.isError && !check.data && <ErrorState error={check.error} onRetry={check.refetch} />}
        {accounts.isLoading && <Loading />}
        {accounts.isError && <ErrorState error={accounts.error} onRetry={accounts.refetch} />}
        {accounts.data && !accounts.isError && missingAccount && <ErrorState error={{ status: 0, message: 'Cash account details are incomplete. Refresh and try again.' }} onRetry={accounts.refetch} />}
        {check.data && accounts.data && <CloseForm scope={scope} period={period} cutoff={cutoff} onClose={onClose} data={check.data} accounts={accounts.data} accountsReady={accountsReady} checking={check.isFetching} checkError={check.error} setBusy={setBusy} refresh={async () => {
            const result = await check.refetch()
            if (result.isError) throw result.error
            return result.data
          }} />}
      </DialogContent>
    </Dialog>
  )
}
