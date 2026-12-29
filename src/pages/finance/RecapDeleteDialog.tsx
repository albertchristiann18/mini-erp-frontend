import { useId } from 'react'
import { Button } from '../../components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '../../components/ui/dialog'
import { useDeleteRecap } from '../../hooks/api/useRecap'
import { jakartaDateTime } from '../../hooks/finance/financePeriod'
import { serverMessage, type ApiError } from '../../lib/errors'
import { focusOnMount, formatIDR } from '../../lib/utils'
import type { FinanceCashAccount, RecapRow } from '../../types/finance'
import { categoryOptions, conflictMessages } from './recapOptions'

const refusalMessages: Record<string, string> = {
  ...conflictMessages,
  exceeds_stock_owed: 'This entry cannot be deleted because a later stock pay back would then be more than the amount owed.',
}

function refusal(error: ApiError) {
  return refusalMessages[error.code ?? ''] ?? serverMessage(error)
}

interface RecapDeleteDialogProps {
  row: RecapRow
  accounts: FinanceCashAccount[]
  onClose: () => void
  onDeleted: () => void
}

export function RecapDeleteDialog({ row, accounts, onClose, onDeleted }: RecapDeleteDialogProps) {
  const remove = useDeleteRecap()
  const descriptionId = useId()
  const name = row.label || (categoryOptions.find(category => category.id === row.category)?.name ?? row.category)
  const account = accounts.find(option => option.id === row.cash_account)?.name ?? row.cash_account

  async function confirm() {
    try {
      await remove.mutateAsync(row.id)
      onDeleted()
    } catch {
      // The mutation's error is shown in the dialog.
    }
  }

  return (
    <Dialog open onOpenChange={open => { if (!open && !remove.isPending) onClose() }}>
      <DialogContent aria-describedby={descriptionId}>
        <DialogHeader><DialogTitle>Delete transaction</DialogTitle></DialogHeader>
        <div id={descriptionId}>
          <p className="text-sm font-medium tabular-nums">{name} · {jakartaDateTime(row.occurred_at)} · {account} · {formatIDR(row.amount)}</p>
          {row.transfer_pair && <p className="text-sm text-muted-foreground">Both sides of this transfer will be deleted.</p>}
        </div>
        {remove.error && <p ref={focusOnMount} tabIndex={-1} role="alert" className="text-sm text-destructive">{refusal(remove.error)}</p>}
        <DialogFooter>
          <Button type="button" variant="outline" disabled={remove.isPending} onClick={onClose}>Cancel</Button>
          <Button type="button" variant="destructive" disabled={remove.isPending} onClick={confirm}>{remove.isPending ? 'Deleting…' : 'Delete'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
