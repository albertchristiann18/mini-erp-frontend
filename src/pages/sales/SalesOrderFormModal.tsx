import { useForm, useFieldArray } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Plus, Trash2 } from 'lucide-react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '../../components/ui/dialog'
import { FormField } from '../../components/ui/form'
import { Input } from '../../components/ui/input'
import { Button } from '../../components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../components/ui/select'
import { useWarehouses, useProductVariants } from '../../hooks/api/inventory'
import { useCreateSalesOrder } from '../../hooks/api/useSales'
import { toast } from '../../lib/toast'
import { applyApiErrors } from '../../lib/formHelpers'
import { serverMessage, type ApiError } from '../../lib/errors'

const itemSchema = z.object({
  product_variant_id: z.string().min(1, 'Variant required'),
  quantity: z.number().min(1, 'Min 1'),
  selling_price: z.number().min(0),
  commission_fee: z.number().min(0),
})

const schema = z.object({
  warehouse_id: z.string().min(1, 'Warehouse is required'),
  items: z.array(itemSchema).min(1, 'At least one item required'),
})
type FormValues = z.infer<typeof schema>

interface Props {
  open: boolean
  onClose: () => void
}

export function SalesOrderFormModal({ open, onClose }: Props) {
  const { data: warehousesData } = useWarehouses()
  const { data: variantsData } = useProductVariants()
  const createMutation = useCreateSalesOrder()

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { warehouse_id: '', items: [{ product_variant_id: '', quantity: 1, selling_price: 0, commission_fee: 0 }] },
  })
  const { register, handleSubmit, reset, setValue, watch, control, formState: { errors, isSubmitting } } = form

  const { fields, append, remove } = useFieldArray({ control, name: 'items' })

  const handleClose = () => { reset(); onClose() }

  const onSubmit = async (values: FormValues) => {
    try {
      await createMutation.mutateAsync({ ...values, order_date: new Date().toISOString() })
      toast.success('Sales order created')
      handleClose()
    } catch (err) {
      const error = err as ApiError
      applyApiErrors(form, error)
      // Only the warehouse error has a field to show it; anything else would otherwise vanish.
      const rejected = Object.keys(error.fieldErrors ?? {})
      if (rejected.join() !== 'warehouse_id') toast.error(serverMessage(error))
    }
  }

  const warehouses = warehousesData?.results ?? []
  const variants = variantsData?.results ?? []

  return (
    <Dialog open={open} onOpenChange={(o) => !o && handleClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>New Sales Order</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <FormField label="Warehouse" error={errors.warehouse_id?.message} required>
            <Select
              value={watch('warehouse_id')}
              onValueChange={(v) => setValue('warehouse_id', v, { shouldValidate: true })}
            >
              <SelectTrigger><SelectValue placeholder="Select warehouse" /></SelectTrigger>
              <SelectContent>
                {warehouses.map(w => (
                  <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-foreground">Order Items</p>
              <Button type="button" variant="outline" size="sm" onClick={() => append({ product_variant_id: '', quantity: 1, selling_price: 0, commission_fee: 0 })}>
                <Plus className="h-3 w-3 mr-1" /> Add Item
              </Button>
            </div>
            {fields.map((field, i) => (
              <div key={field.id} className="grid grid-cols-[1fr_60px_100px_80px_32px] gap-2 items-end">
                <FormField label={i === 0 ? 'Variant' : ''} error={errors.items?.[i]?.product_variant_id?.message}>
                  <Select
                    value={watch(`items.${i}.product_variant_id`)}
                    onValueChange={(v) => setValue(`items.${i}.product_variant_id`, v, { shouldValidate: true })}
                  >
                    <SelectTrigger><SelectValue placeholder="Select variant" /></SelectTrigger>
                    <SelectContent>
                      {variants.map(v => (
                        <SelectItem key={v.id} value={v.id}>{v.name} ({v.sku})</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </FormField>
                <FormField label={i === 0 ? 'Qty' : ''} error={errors.items?.[i]?.quantity?.message}>
                  <Input type="number" {...register(`items.${i}.quantity`, { valueAsNumber: true })} />
                </FormField>
                <FormField label={i === 0 ? 'Sell Price' : ''} error={errors.items?.[i]?.selling_price?.message}>
                  <Input type="number" {...register(`items.${i}.selling_price`, { valueAsNumber: true })} />
                </FormField>
                <FormField label={i === 0 ? 'Mkt Fee' : ''} error={errors.items?.[i]?.commission_fee?.message}>
                  <Input type="number" {...register(`items.${i}.commission_fee`, { valueAsNumber: true })} />
                </FormField>
                <Button type="button" variant="ghost" size="icon" onClick={() => remove(i)} className="text-red-500 hover:text-red-600 self-end">
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={handleClose}>Cancel</Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Creating...' : 'Create Order'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
