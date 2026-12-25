import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Button } from '../../components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '../../components/ui/dialog'
import { FormField } from '../../components/ui/form'
import { ErrorState, Loading } from '../../components/ui/queryPrimitives'
import { Textarea } from '../../components/ui/textarea'
import { useFinancePeriodHistory, useReopenFinancePeriod } from '../../hooks/api/useFinancePeriodClose'
import { serverMessage, type ApiError } from '../../lib/errors'

const schema = z.object({
  reason: z.string().trim().min(1, 'Reason is required.').max(500, 'Reason must be 500 characters or fewer.'),
})
type Fields = z.infer<typeof schema>

const focusOnMount = (node: HTMLElement | null) => node?.focus()

interface FinancePeriodReopenDialogProps {
  entity: string
  period: string
  onClose: () => void
}

export function FinancePeriodReopenDialog({ entity, period, onClose }: FinancePeriodReopenDialogProps) {
  const reopen = useReopenFinancePeriod()
  const history = useFinancePeriodHistory(`entity:${entity}`, period)
  // A cached list may be out of date, so only a fetch made by this dialog counts.
  const checking = history.isFetching || !history.isFetchedAfterMount
  const failed = !checking && history.isError
  const later = checking || failed ? undefined : history.data?.later_closed_periods
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<Fields>({
    resolver: zodResolver(schema),
    defaultValues: { reason: '' },
  })

  async function save({ reason }: Fields) {
    if (!later) return
    try {
      await reopen.mutateAsync({ entity, period, reason })
      onClose()
    } catch (failure) {
      const apiError = failure as ApiError
      const { reason: reasonError, ...others } = apiError.fieldErrors ?? {}
      const message = reasonError ? Object.values(others).join(' ') : serverMessage(apiError)
      if (message) setError('root.server', { type: reasonError ? 'alongside-reason' : 'alone', message })
      if (reasonError) setError('reason', { message: reasonError }, { shouldFocus: true })
    }
  }

  return (
    <Dialog open onOpenChange={open => { if (!open && !isSubmitting) onClose() }}>
      <DialogContent aria-describedby={undefined} className="max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Reopen period</DialogTitle></DialogHeader>
        <form className="grid gap-3" onSubmit={handleSubmit(save)}>
          {checking && <Loading className="py-3" />}
          {failed && <div className="flex items-center gap-2 text-sm text-destructive">
            <span>Could not load the later closed months.</span>
            <ErrorState compact error={history.error!} onRetry={history.refetch} />
          </div>}
          {later && later.length > 0 && <div className="text-sm">
            <p>These later months will become outdated:</p>
            <ul className="list-disc pl-5 tabular-nums">{later.map(month => <li key={month}>{month}</li>)}</ul>
          </div>}
          {later?.length === 0 && <p className="text-sm">No later months will become outdated.</p>}
          <FormField label="Reason" htmlFor="reopen-reason" required error={errors.reason?.message}>
            <Textarea id="reopen-reason" autoFocus aria-required="true" aria-invalid={!!errors.reason}
              aria-describedby={errors.reason ? 'reopen-reason-error' : undefined} {...register('reason')} />
          </FormField>
          {errors.root?.server && <p ref={errors.root.server.type === 'alone' ? focusOnMount : undefined} tabIndex={-1} role="alert" className="text-sm text-destructive">{errors.root.server.message}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={isSubmitting} onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={isSubmitting || !later}>{isSubmitting ? 'Reopening…' : 'Confirm reopen'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
