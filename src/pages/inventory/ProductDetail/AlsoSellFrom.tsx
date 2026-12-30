import { useState } from 'react'
import { useController, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Button } from '../../../components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '../../../components/ui/dialog'
import { Label } from '../../../components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../components/ui/select'
import { useCreateMirror } from '../../../hooks/api/inventory'
import { useFinanceScopeOptions } from '../../../hooks/api/useRecap'
import { serverMessage, type ApiError } from '../../../lib/errors'
import { useFocusAfterFailedSave } from '../../../lib/formHelpers'
import { toast } from '../../../lib/toast'
import type { Product } from '../../../types/inventory'

const schema = z.object({ business_entity: z.string().min(1, 'Choose an entity.') })

interface MirrorFormProps {
  entities: { id: string; name: string }[]
  create: ReturnType<typeof useCreateMirror>
  onClose: () => void
}

function MirrorForm({ entities, create, onClose }: MirrorFormProps) {
  const form =
    useForm<z.infer<typeof schema>>({
      resolver: zodResolver(schema), defaultValues: { business_entity: '' },
      // A disabled control cannot take focus; useFocusAfterFailedSave focuses once saving ends.
      shouldFocusError: false,
    })
  const { control, handleSubmit, setError, formState: { errors, isSubmitting } } = form
  const { field: { ref, value, onChange } } = useController({ control, name: 'business_entity' })
  const error = errors.business_entity?.message
  useFocusAfterFailedSave(form, 'business_entity')

  async function save({ business_entity }: z.infer<typeof schema>) {
    try {
      await create.mutateAsync(business_entity)
      toast.success('Mirror added')
      onClose()
    } catch (failure) {
      const apiError = failure as ApiError
      const message = serverMessage(apiError, 'Failed to add the mirror')
      if (apiError.status === 400) setError('business_entity', { message })
      else toast.error(message)
    }
  }

  return (
    <form noValidate className="grid gap-2" onSubmit={handleSubmit(save)}>
      <Label htmlFor="mirror-entity">Entity</Label>
      {/* Radix can emit '' while the options are syncing. */}
      <Select value={value} onValueChange={next => { if (next) onChange(next) }} disabled={isSubmitting}>
        <SelectTrigger ref={ref} id="mirror-entity" aria-invalid={!!error} aria-describedby={error ? 'mirror-entity-error' : undefined}>
          <SelectValue placeholder="Choose an entity" />
        </SelectTrigger>
        <SelectContent>
          {entities.map(e => <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>)}
        </SelectContent>
      </Select>
      {error && <p id="mirror-entity-error" role="alert" className="text-sm text-destructive">{error}</p>}
      <DialogFooter>
        <Button type="button" variant="outline" disabled={isSubmitting} onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={isSubmitting}>{isSubmitting ? 'Adding…' : 'Add'}</Button>
      </DialogFooter>
    </form>
  )
}

interface AlsoSellFromProps {
  product: Product
}

export function AlsoSellFrom({ product }: AlsoSellFromProps) {
  const scopes = useFinanceScopeOptions()
  const create = useCreateMirror(product.id)
  const [open, setOpen] = useState(false)
  // Stopped mirrors count too: they are resumed, not created again.
  const taken = new Set([product.business_entity, ...product.mirrors.map(m => m.business_entity)])
  const entities = product.business_entity ? (scopes.data?.entities ?? []).filter(e => e.is_active && !taken.has(e.id)) : []

  return (
    <>
      <Button size="sm" variant="outline" disabled={entities.length === 0 || create.isPending} onClick={() => setOpen(true)}>
        Also sell from...
      </Button>
      <Dialog open={open} onOpenChange={next => { if (!create.isPending) setOpen(next) }}>
        <DialogContent aria-describedby="mirror-effect">
          <DialogHeader>
            <DialogTitle>Also sell from another entity</DialogTitle>
            <p id="mirror-effect" className="text-sm text-muted-foreground">It sells from this product&apos;s stock.</p>
          </DialogHeader>
          <MirrorForm entities={entities} create={create} onClose={() => setOpen(false)} />
        </DialogContent>
      </Dialog>
    </>
  )
}
