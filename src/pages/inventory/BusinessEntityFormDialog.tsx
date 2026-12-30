import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Link } from 'react-router-dom'
import { useCreateBusinessEntity, useUpdateBusinessEntity } from '../../hooks/api/inventory'
import { useFinanceScopeOptions } from '../../hooks/api/useRecap'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '../../components/ui/dialog'
import { FormField } from '../../components/ui/form'
import { Input } from '../../components/ui/input'
import { Button } from '../../components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../components/ui/select'
import { ErrorState, Loading } from '../../components/ui/queryPrimitives'
import { applyApiErrors, useFocusAfterFailedSave } from '../../lib/formHelpers'
import { serverMessage, type ApiError } from '../../lib/errors'
import { toast } from '../../lib/toast'
import type { BusinessEntity } from '../../types/inventory'

const schema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(255, 'Name must be 255 characters or fewer'),
  brand_id: z.string().min(1, 'Brand is required'),
})
type FormValues = z.infer<typeof schema>

interface Props {
  open: boolean
  entity?: BusinessEntity
  onClose: () => void
  returnFocus: (event: Event) => void
}

export function BusinessEntityFormDialog({ open, entity, onClose, returnFocus }: Props) {
  const create = useCreateBusinessEntity()
  const update = useUpdateBusinessEntity()
  const saving = create.isPending || update.isPending

  return (
    // No closing while saving: the error would be lost, and a late success would close the next dialog.
    <Dialog open={open} onOpenChange={o => { if (!o && !saving) onClose() }}>
      <DialogContent aria-describedby={undefined} onCloseAutoFocus={returnFocus}>
        <DialogHeader>
          <DialogTitle>{entity ? 'Edit Business Entity' : 'New Business Entity'}</DialogTitle>
        </DialogHeader>
        {/* Mounted only while open, so every opening starts from fresh values. */}
        <EntityForm entity={entity} create={create} update={update} onClose={onClose} />
      </DialogContent>
    </Dialog>
  )
}

interface EntityFormProps extends Pick<Props, 'entity' | 'onClose'> {
  create: ReturnType<typeof useCreateBusinessEntity>
  update: ReturnType<typeof useUpdateBusinessEntity>
}

function EntityForm({ entity, create, update, onClose }: EntityFormProps) {
  const scopes = useFinanceScopeOptions()
  const brands = scopes.data?.brands.filter(brand => brand.is_active)
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { name: entity?.name ?? '', brand_id: entity?.brand_id ?? '' },
    // useFocusAfterFailedSave covers both client and server errors.
    shouldFocusError: false,
  })
  const { errors, isSubmitting } = form.formState
  // The last call wins, so the upper field comes last.
  useFocusAfterFailedSave(form, 'brand_id')
  useFocusAfterFailedSave(form, 'name')

  const onSubmit = async ({ name, brand_id }: FormValues) => {
    try {
      if (entity) await update.mutateAsync({ id: entity.id, data: { name } })
      else await create.mutateAsync({ name, brand_id })
      toast.success(entity ? 'Business entity updated' : 'Business entity created')
      onClose()
    } catch (err) {
      const error = err as ApiError
      if (!applyApiErrors(form, error)) {
        toast.error(serverMessage(error, 'Failed to save business entity'))
        form.setFocus('name')
      }
    }
  }

  const renderBrand = () => {
    if (!brands) {
      if (!scopes.isError) return <Loading className="py-2" />
      return <ErrorState className="py-2" error={scopes.error} onRetry={scopes.refetch} />
    }
    if (brands.length === 0) {
      return (
        <p className="text-sm text-muted-foreground">
          There is no active brand. <Link to="/inventory/brands" className="text-primary underline">Create a brand first</Link>
        </p>
      )
    }
    return (
      <Controller
        control={form.control}
        name="brand_id"
        render={({ field }) => (
          // Inside a <form>, Radix can emit '' while the options are syncing.
          <Select value={field.value} onValueChange={value => { if (value) field.onChange(value) }}>
            <SelectTrigger
              id="entity-brand"
              ref={field.ref}
              aria-invalid={!!errors.brand_id}
              aria-describedby={errors.brand_id ? 'entity-brand-error' : undefined}
            >
              <SelectValue placeholder="Choose a brand" />
            </SelectTrigger>
            <SelectContent>
              {brands.map(brand => <SelectItem key={brand.id} value={brand.id}>{brand.name}</SelectItem>)}
            </SelectContent>
          </Select>
        )}
      />
    )
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
      <FormField label="Name" htmlFor="entity-name" error={errors.name?.message} required>
        <Input
          id="entity-name"
          aria-invalid={!!errors.name}
          aria-describedby={errors.name ? 'entity-name-error' : undefined}
          {...form.register('name')}
        />
      </FormField>
      {entity ? (
        <div className="space-y-1">
          <p className="text-sm font-medium text-foreground">Brand</p>
          <p className="text-sm">{entity.brand_name}</p>
        </div>
      ) : (
        <>
          <FormField label="Brand" htmlFor="entity-brand" error={errors.brand_id?.message} required>
            {renderBrand()}
            <p className="text-xs text-muted-foreground">The brand cannot be changed later.</p>
          </FormField>
          <p className="text-sm text-muted-foreground">A manual sales channel is created too.</p>
        </>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" disabled={isSubmitting} onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={isSubmitting || (!entity && !brands?.length)}>
          {isSubmitting ? 'Saving...' : entity ? 'Update' : 'Create'}
        </Button>
      </DialogFooter>
    </form>
  )
}
