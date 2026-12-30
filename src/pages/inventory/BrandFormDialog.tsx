import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useCreateBrand, useUpdateBrand } from '../../hooks/api/inventory'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '../../components/ui/dialog'
import { FormField } from '../../components/ui/form'
import { Input } from '../../components/ui/input'
import { Button } from '../../components/ui/button'
import { applyApiErrors, useFocusAfterFailedSave } from '../../lib/formHelpers'
import { serverMessage, type ApiError } from '../../lib/errors'
import { toast } from '../../lib/toast'
import type { Brand } from '../../types/inventory'

const schema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(255, 'Name must be 255 characters or fewer'),
  is_active: z.boolean(),
})
type FormValues = z.infer<typeof schema>

interface Props {
  open: boolean
  brand?: Brand
  onClose: () => void
  returnFocus: (event: Event) => void
}

export function BrandFormDialog({ open, brand, onClose, returnFocus }: Props) {
  const create = useCreateBrand()
  const update = useUpdateBrand()
  const saving = create.isPending || update.isPending

  return (
    // No closing while saving: the error would be lost, and a late success would close the next dialog.
    <Dialog open={open} onOpenChange={o => { if (!o && !saving) onClose() }}>
      <DialogContent aria-describedby={undefined} onCloseAutoFocus={returnFocus}>
        <DialogHeader>
          <DialogTitle>{brand ? 'Edit Brand' : 'New Brand'}</DialogTitle>
        </DialogHeader>
        {/* Mounted only while open, so every opening starts from fresh values. */}
        <BrandForm brand={brand} create={create} update={update} onClose={onClose} />
      </DialogContent>
    </Dialog>
  )
}

interface BrandFormProps extends Pick<Props, 'brand' | 'onClose'> {
  create: ReturnType<typeof useCreateBrand>
  update: ReturnType<typeof useUpdateBrand>
}

function BrandForm({ brand, create, update, onClose }: BrandFormProps) {
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { name: brand?.name ?? '', is_active: brand?.is_active ?? true },
    // useFocusAfterFailedSave covers both client and server errors.
    shouldFocusError: false,
  })
  const { errors, isSubmitting } = form.formState
  useFocusAfterFailedSave(form, 'name')

  const onSubmit = async (data: FormValues) => {
    try {
      if (brand) await update.mutateAsync({ id: brand.id, data })
      else await create.mutateAsync(data)
      toast.success(brand ? 'Brand updated' : 'Brand created')
      onClose()
    } catch (err) {
      const error = err as ApiError
      if (!applyApiErrors(form, error)) {
        toast.error(serverMessage(error, 'Failed to save brand'))
        form.setFocus('name')
      }
    }
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
      <FormField label="Name" htmlFor="brand-name" error={errors.name?.message} required>
        <Input
          id="brand-name"
          placeholder="Brand name"
          aria-invalid={!!errors.name}
          aria-describedby={errors.name ? 'brand-name-error' : undefined}
          {...form.register('name')}
        />
      </FormField>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" className="rounded" {...form.register('is_active')} />
        Active
      </label>
      <DialogFooter>
        <Button type="button" variant="outline" disabled={isSubmitting} onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Saving...' : brand ? 'Update' : 'Create'}
        </Button>
      </DialogFooter>
    </form>
  )
}
