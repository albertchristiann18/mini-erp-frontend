import { useEffect, useRef } from 'react'
import { useUpdateBusinessEntity } from '../../hooks/api/inventory'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '../../components/ui/dialog'
import { Button } from '../../components/ui/button'
import { serverMessage } from '../../lib/errors'
import { toast } from '../../lib/toast'
import type { BusinessEntity } from '../../types/inventory'

interface Props {
  open: boolean
  entity?: BusinessEntity
  onClose: () => void
  returnFocus: (event: Event) => void
}

export function SwitchOffDialog({ open, entity, onClose, returnFocus }: Props) {
  // Its own mutation: a pending switch off must not disable the row button that gets focus back.
  const update = useUpdateBusinessEntity()
  const confirmRef = useRef<HTMLButtonElement>(null)
  // In an effect: in onError the button is still disabled and cannot take focus.
  useEffect(() => {
    if (update.isError) confirmRef.current?.focus()
  }, [update.isError])

  const confirm = () => {
    if (!entity) return
    update.mutate({ id: entity.id, data: { is_active: false } }, {
      onSuccess: () => { toast.success('Business entity switched off'); onClose() },
      onError: error => toast.error(serverMessage(error, 'Failed to switch off business entity')),
    })
  }

  return (
    <Dialog open={open} onOpenChange={o => { if (!o && !update.isPending) onClose() }}>
      <DialogContent aria-describedby="switch-off-effects" onCloseAutoFocus={returnFocus}>
        <DialogHeader>
          <DialogTitle>Switch off {entity?.name}?</DialogTitle>
        </DialogHeader>
        <p id="switch-off-effects" className="text-sm text-muted-foreground">
          It can no longer be chosen for new products, orders or channels. Its reports and past records stay. You can no longer add stock with a cost to its products by hand. Orders already placed can still be received.
        </p>
        <DialogFooter>
          <Button variant="outline" disabled={update.isPending} onClick={onClose}>Cancel</Button>
          <Button ref={confirmRef} onClick={confirm} disabled={update.isPending}>Switch off</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
