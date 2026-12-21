import { Button } from '../../components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '../../components/ui/dialog'
import { useReopenFinancePeriod } from '../../hooks/api/useFinancePeriodClose'

interface FinancePeriodReopenDialogProps {
  entity: string
  period: string
  onClose: () => void
}

export function FinancePeriodReopenDialog({ entity, period, onClose }: FinancePeriodReopenDialogProps) {
  const reopen = useReopenFinancePeriod()
  async function confirm() {
    try {
      await reopen.mutateAsync({ entity, period })
      onClose()
    } catch {
      // The mutation error is shown in the dialog.
    }
  }
  return (
    <Dialog open onOpenChange={open => { if (!open && !reopen.isPending) onClose() }}>
      <DialogContent aria-describedby={undefined}>
        <DialogHeader><DialogTitle>Reopen period</DialogTitle></DialogHeader>
        <p>Reopen this period? Later closed periods may need to be closed again.</p>
        {reopen.error && <div role="alert">
          <p>{reopen.error.message}</p>
          {Object.entries(reopen.error.fieldErrors ?? {}).map(([field, message]) => <p key={field}>{message}</p>)}
        </div>}
        <DialogFooter>
          <Button type="button" variant="outline" disabled={reopen.isPending} onClick={onClose}>Cancel</Button>
          <Button type="button" disabled={reopen.isPending} onClick={confirm}>{reopen.isPending ? 'Reopening…' : 'Confirm reopen'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
