import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '../../components/ui/dialog'
import { FormField } from '../../components/ui/form'
import { Input } from '../../components/ui/input'
import { Textarea } from '../../components/ui/textarea'
import { Button } from '../../components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../components/ui/select'
import { ErrorState, Loading } from '../../components/ui/queryPrimitives'
import { useRecordPayment } from '../../hooks/api/useFinance'
import { useFinanceCashAccounts } from '../../hooks/api/useRecap'
import { toast } from '../../lib/toast'
import { applyApiErrors } from '../../lib/formHelpers'
import { formatIDR } from '../../lib/utils'
import { jakartaDay } from '../../hooks/finance/financePeriod'
import { dateFieldError } from '../../lib/dateFieldError'
import { wibInstant } from '../../lib/wibTime'
import { serverMessage, type ApiError } from '../../lib/errors'

const today = () => jakartaDay(new Date().toISOString())

const schema = z.object({
  amount: z.number().min(1, 'Amount must be > 0'),
  payment_method: z.enum(['CASH', 'TRANSFER', 'EWALLET']),
  payment_date: z.string().min(1, 'Date is required')
    .refine(date => date <= today(), 'Date cannot be in the future'),
  cash_account_id: z.string().min(1, 'Select a cash account'),
  note: z.string().optional(),
})
type FormValues = z.infer<typeof schema>

interface Props {
  open: boolean
  onClose: () => void
  apId: string
  remainingAmount: number
  entityId: string | null
  entityName: string | null
}

export function RecordPaymentModal({ open, onClose, apId, remainingAmount, entityId, entityName }: Props) {
  const mutation = useRecordPayment()
  const accounts = useFinanceCashAccounts(entityId ?? undefined, !!entityId)
  const activeAccounts = (accounts.data ?? []).filter(account => account.is_active)
  // Fixed per opening, so a retry sends identical data and the server records it once.
  const [opening] = useState(() => ({ requestId: crypto.randomUUID(), at: new Date().toISOString() }))

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      payment_method: 'TRANSFER',
      payment_date: jakartaDay(opening.at),
      cash_account_id: '',
    },
  })

  const { register, handleSubmit, reset, setValue, watch, formState: { errors, isSubmitting } } = form

  // A date change re-renders, so the input's max is today's Jakarta date then, not the opening day's.
  watch('payment_date')

  const handleClose = () => { reset(); onClose() }

  const onSubmit = async (values: FormValues) => {
    if (values.amount > remainingAmount) {
      toast.error(`Amount exceeds remaining balance of ${formatIDR(remainingAmount)}`)
      return
    }
    try {
      const occurred_at = values.payment_date === jakartaDay(opening.at)
        ? opening.at : wibInstant(`${values.payment_date}T00:00:00`)
      await mutation.mutateAsync({ id: apId, data: { ...values, occurred_at, request_id: opening.requestId } })
      toast.success('Payment recorded')
      handleClose()
    } catch (err) {
      const error = err as ApiError
      const dateError = dateFieldError(error, 'This month is closed. Choose a date in an open month.')
      if (dateError) {
        form.setError('payment_date', { message: dateError })
      } else if (error.code === 'request_id_conflict' || !error.status || error.status >= 500) {
        // A lost reply or a server failure can come after the payment was saved.
        toast.error('This payment may already be recorded. Close this window and check the bill before trying again.')
      } else if (!applyApiErrors(form, error)) {
        toast.error(serverMessage(error, 'Failed to record payment'))
      }
    }
  }

  const renderAccountField = () => {
    if (!entityId) {
      return <p className="text-sm text-destructive">This order has no business entity, so it cannot be paid from a cash account. Set the entity on the order first.</p>
    }
    if (!accounts.data) {
      return accounts.isError
        ? <ErrorState error={accounts.error} onRetry={accounts.refetch} className="py-2" />
        : <Loading className="py-2" />
    }
    if (!activeAccounts.length) {
      return <p className="text-sm text-destructive">No active cash account for {entityName}.</p>
    }
    const error = errors.cash_account_id?.message
    return (
      <FormField label="Cash account" htmlFor="cash_account_id" error={error} required>
        <Select
          name="cash_account_id"
          value={watch('cash_account_id')}
          onValueChange={(v) => setValue('cash_account_id', v, { shouldValidate: true })}
        >
          <SelectTrigger id="cash_account_id" aria-invalid={!!error} aria-describedby={error ? 'cash_account_id-error' : undefined}>
            <SelectValue placeholder="Select a cash account" />
          </SelectTrigger>
          <SelectContent>
            {activeAccounts.map(account => <SelectItem key={account.id} value={account.id}>{account.name}</SelectItem>)}
          </SelectContent>
        </Select>
      </FormField>
    )
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o && !isSubmitting) handleClose() }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Record Payment</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground -mt-2 mb-2">
          Remaining balance: <span className="font-medium text-foreground">{formatIDR(remainingAmount)}</span>
        </p>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <FormField label="Amount (IDR)" error={errors.amount?.message} required>
            <Input type="number" {...register('amount', { valueAsNumber: true })} placeholder="0" max={remainingAmount} />
          </FormField>
          {renderAccountField()}
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Payment Method" error={errors.payment_method?.message} required>
              <Select
                value={watch('payment_method')}
                onValueChange={(v) => setValue('payment_method', v as FormValues['payment_method'], { shouldValidate: true })}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {['CASH', 'TRANSFER', 'EWALLET'].map(m => (
                    <SelectItem key={m} value={m}>{m}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <FormField label="Payment Date" htmlFor="payment_date" error={errors.payment_date?.message} required>
              <Input id="payment_date" type="date" max={today()} aria-invalid={!!errors.payment_date}
                aria-describedby={errors.payment_date ? 'payment_date-error' : undefined} {...register('payment_date')} />
            </FormField>
          </div>
          <FormField label="Note" error={errors.note?.message}>
            <Textarea {...register('note')} placeholder="Optional note" />
          </FormField>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={isSubmitting} onClick={handleClose}>Cancel</Button>
            <Button type="submit" disabled={isSubmitting || !activeAccounts.length}>
              {isSubmitting ? 'Recording...' : 'Record Payment'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
