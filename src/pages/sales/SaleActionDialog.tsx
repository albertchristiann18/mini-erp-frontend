import { useEffect, useState } from 'react'
import { useController, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Button } from '../../components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '../../components/ui/dialog'
import { WibDateTimeField } from '../../components/ui/WibDateTimeField'
import { useCancelSalesOrder, useConfirmSalesOrder } from '../../hooks/api/useSales'
import { dateFieldError } from '../../lib/dateFieldError'
import { serverMessage, type ApiError } from '../../lib/errors'
import { toast } from '../../lib/toast'
import { wibFieldValue, wibToIso } from '../../lib/wibTime'
import type { SalesOrder } from '../../types/sales'

const copy = {
  confirm: {
    title: 'Confirm order', verb: 'confirms', dismiss: 'Back', saving: 'Confirming…',
    done: 'Order confirmed', failed: 'Failed to confirm order',
  },
  cancel: {
    title: 'Cancel order', verb: 'cancels', dismiss: 'Keep order', saving: 'Cancelling…',
    done: 'Order cancelled', failed: 'Failed to cancel order',
  },
}

export type SaleAction = keyof typeof copy

interface SaleActionDialogProps {
  action: SaleAction
  order: SalesOrder
  onClose: () => void
}

export function SaleActionDialog({ action, order, onClose }: SaleActionDialogProps) {
  const confirming = action === 'confirm'
  const text = copy[action]
  const confirmMutation = useConfirmSalesOrder()
  const cancelMutation = useCancelSalesOrder()
  const [prefill] = useState(() => wibFieldValue(confirming ? order.order_date : undefined))
  const schema = z.object({
    date: z.string().superRefine((value, context) => {
      // Both are WIB text to the minute, so they compare as strings.
      const message = !wibToIso(value) ? 'Enter a date and time.'
        : confirming && value < prefill ? 'Date cannot be before the sale.' : undefined
      if (message) context.addIssue({ code: 'custom', message })
    }),
  })
  const { control, handleSubmit, setError, setFocus, getFieldState, formState: { errors, isSubmitting, submitCount } } =
    useForm<z.infer<typeof schema>>({
      resolver: zodResolver(schema), defaultValues: { date: prefill },
      // It focuses before the error is rendered; the effect below focuses instead.
      shouldFocusError: false,
    })
  const { field: { ref, value, onChange } } = useController({ control, name: 'date' })

  useEffect(() => {
    if (!isSubmitting && getFieldState('date').invalid) setFocus('date')
  }, [submitCount, isSubmitting, getFieldState, setFocus])

  async function save({ date }: z.infer<typeof schema>) {
    // Untouched: confirming keeps the sale's exact date; cancelling lets the server use "now".
    const occurred_at = date !== prefill ? wibToIso(date) : confirming ? order.order_date : undefined
    try {
      await (confirming ? confirmMutation : cancelMutation).mutateAsync({ id: order.id, ...(occurred_at && { occurred_at }) })
      toast.success(text.done)
      onClose()
    } catch (failure) {
      const message = dateFieldError(failure as ApiError)
      if (message) setError('date', { message })
      else toast.error(serverMessage(failure as ApiError, text.failed))
    }
  }

  return (
    <Dialog open onOpenChange={open => { if (!open && !isSubmitting) onClose() }}>
      <DialogContent aria-describedby="sale-action-effect">
        <DialogHeader><DialogTitle>{text.title}</DialogTitle></DialogHeader>
        {/* A half-filled date reads as empty; show our message, not the browser's bubble. */}
        <form noValidate className="grid gap-3" onSubmit={handleSubmit(save)}>
          <p id="sale-action-effect" className="text-sm text-muted-foreground">
            This {text.verb} order <span className="font-medium text-foreground">{order.order_number}</span> on the date below.
          </p>
          <WibDateTimeField ref={ref} id="sale-action-date" value={value} onChange={onChange}
            error={errors.date?.message} />
          <DialogFooter>
            <Button type="button" variant="outline" disabled={isSubmitting} onClick={onClose}>{text.dismiss}</Button>
            <Button type="submit" disabled={isSubmitting}>{isSubmitting ? text.saving : text.title}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
