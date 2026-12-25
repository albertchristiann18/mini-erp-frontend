import { useEffect, useRef, useState } from 'react'
import { useForm, useFieldArray, type FieldError, type UseFormRegisterReturn } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Plus, Trash2 } from 'lucide-react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '../../components/ui/dialog'
import { FormField } from '../../components/ui/form'
import { Input } from '../../components/ui/input'
import { Button } from '../../components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../components/ui/select'
import { VariantSearchSelect } from '../../components/ui/VariantSearchSelect'
import { useWarehouses } from '../../hooks/api/inventory'
import { useCreateSalesOrder } from '../../hooks/api/useSales'
import { toast } from '../../lib/toast'
import { applyApiErrors, useResetOnOpen } from '../../lib/formHelpers'
import { wibLocalTime, wibInstant } from '../../lib/wibTime'
import { serverMessage, type ApiError } from '../../lib/errors'

const itemSchema = z.object({
  product_variant_id: z.string().min(1, 'Variant required'),
  quantity: z.number().min(1, 'Min 1'),
  selling_price: z.number().min(0),
  commission_fee: z.number().min(0),
})

const schema = z.object({
  marketplace_order_number: z.string().trim().min(1, 'Order number is required').max(255, 'Max 255 characters'),
  order_date: z.string().min(1, 'Sale date is required')
    .refine(v => !v || !Number.isNaN(Date.parse(wibInstant(v))), 'Enter a valid sale date'),
  warehouse_id: z.string().min(1, 'Warehouse is required'),
  items: z.array(itemSchema).min(1, 'At least one item required'),
})
type FormValues = z.infer<typeof schema>

// Server rejections for these show on the field; any other is toasted.
const fieldsShowingErrors = ['marketplace_order_number', 'order_date', 'warehouse_id']

const blankOrder = (): FormValues => ({
  marketplace_order_number: '',
  order_date: wibLocalTime(new Date().toISOString()).slice(0, 16),
  warehouse_id: '',
  items: [{ product_variant_id: '', quantity: 1, selling_price: 0, commission_fee: 0 }],
})

const describedBy = (id: string, error: unknown) =>
  ({ id, 'aria-invalid': !!error, 'aria-describedby': error ? `${id}-error` : undefined })

interface NumberItemFieldProps {
  index: number
  id: string
  label: string
  error: FieldError | undefined
  registration: UseFormRegisterReturn
}

function NumberItemField({ index, id, label, error, registration }: NumberItemFieldProps) {
  const inputId = `so-item-${index}-${id}`
  return (
    <FormField label={index === 0 ? label : ''} htmlFor={inputId} error={error?.message}>
      <Input type="number" aria-label={`${label}, item ${index + 1}`} {...describedBy(inputId, error)} {...registration} />
    </FormField>
  )
}

interface Props {
  open: boolean
  onClose: () => void
}

export function SalesOrderFormModal({ open, onClose }: Props) {
  const { data: warehousesData } = useWarehouses()
  const createMutation = useCreateSalesOrder()

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: blankOrder(),
    // Its order is registration order and it skips the selects; the effect below focuses instead.
    shouldFocusError: false,
  })
  const { register, handleSubmit, reset, setValue, setError, watch, control, formState: { errors, isSubmitting, submitCount } } = form
  useResetOnOpen(form, open, blankOrder())
  const [duplicateId, setDuplicateId] = useState('')
  const formRef = useRef<HTMLFormElement>(null)

  useEffect(() => {
    if (!isSubmitting) formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid="true"]')?.focus()
  }, [submitCount, isSubmitting])

  const { fields, append, remove } = useFieldArray({ control, name: 'items' })

  const handleClose = () => { reset(); onClose() }

  const onSubmit = async (values: FormValues) => {
    try {
      await createMutation.mutateAsync({ ...values, order_date: new Date(wibInstant(values.order_date)).toISOString() })
      toast.success('Sales order created')
      handleClose()
    } catch (err) {
      const error = err as ApiError
      if (error.code === 'duplicate_order_number') {
        setDuplicateId(error.fieldErrors?.order_id ?? '')
        setError('marketplace_order_number', {
          type: 'duplicate',
          message: `This order number is already used by ${error.fieldErrors?.order_number}.`,
        })
        return
      }
      applyApiErrors(form, error)
      const unshown = Object.entries(error.fieldErrors ?? {})
        .filter(([field]) => !fieldsShowingErrors.includes(field))
        .map(([, message]) => message)
      const rest = error.fieldErrors ? unshown.join(' ') : serverMessage(error)
      if (rest) toast.error(rest)
    }
  }

  const warehouses = warehousesData?.results ?? []
  const numberError = errors.marketplace_order_number

  return (
    <Dialog open={open} onOpenChange={(o) => !o && handleClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>New Sales Order</DialogTitle>
        </DialogHeader>
        <form ref={formRef} onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <FormField
            label="Order number"
            htmlFor="so-number"
            required
            error={numberError?.type === 'duplicate' ? (
              <>
                {numberError.message}{' '}
                <a className="text-primary underline" target="_blank" rel="noopener noreferrer"
                  href={`/sales/orders?order=${encodeURIComponent(duplicateId)}`}
                >
                  View sale
                </a>
              </>
            ) : numberError?.message}
          >
            <Input autoComplete="off" {...describedBy('so-number', numberError)} {...register('marketplace_order_number')} />
          </FormField>

          <FormField label="Sale date (WIB)" htmlFor="so-date" error={errors.order_date?.message} required>
            <Input type="datetime-local" {...describedBy('so-date', errors.order_date)} {...register('order_date')} />
          </FormField>

          <FormField label="Warehouse" htmlFor="so-warehouse" error={errors.warehouse_id?.message} required>
            <Select
              value={watch('warehouse_id')}
              onValueChange={(v) => setValue('warehouse_id', v, { shouldValidate: true })}
            >
              <SelectTrigger {...describedBy('so-warehouse', errors.warehouse_id)}><SelectValue placeholder="Select warehouse" /></SelectTrigger>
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
              <Button type="button" variant="outline" size="sm" data-invalid={fields.length === 0 && !!errors.items}
                aria-describedby={fields.length === 0 && errors.items ? 'so-items-error' : undefined}
                onClick={() => append({ product_variant_id: '', quantity: 1, selling_price: 0, commission_fee: 0 })}>
                <Plus className="h-3 w-3 mr-1" /> Add Item
              </Button>
            </div>
            {fields.map((field, i) => (
              <div key={field.id} className="grid grid-cols-[minmax(0,1fr)_60px_100px_80px_32px] gap-2 items-end">
                <FormField label={i === 0 ? 'Variant' : ''} htmlFor={`so-item-${i}-variant`} error={errors.items?.[i]?.product_variant_id?.message}>
                  <VariantSearchSelect
                    showProductName
                    hideNewProduct
                    aria-label={`Variant, item ${i + 1}`}
                    {...describedBy(`so-item-${i}-variant`, errors.items?.[i]?.product_variant_id)}
                    data-invalid={i === 0 && errors.items?.type === 'server'}
                    value={watch(`items.${i}.product_variant_id`)}
                    onSelect={(id) => setValue(`items.${i}.product_variant_id`, id, { shouldValidate: true })}
                  />
                </FormField>
                <NumberItemField index={i} id="quantity" label="Qty" error={errors.items?.[i]?.quantity} registration={register(`items.${i}.quantity`, { valueAsNumber: true })} />
                <NumberItemField index={i} id="selling-price" label="Sell Price" error={errors.items?.[i]?.selling_price} registration={register(`items.${i}.selling_price`, { valueAsNumber: true })} />
                <NumberItemField index={i} id="commission-fee" label="Mkt Fee" error={errors.items?.[i]?.commission_fee} registration={register(`items.${i}.commission_fee`, { valueAsNumber: true })} />
                <Button type="button" variant="ghost" size="icon" aria-label={`Remove item ${i + 1}`} onClick={() => remove(i)} className="text-red-500 hover:text-red-600 self-end">
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
            {fields.length === 0 && errors.items && (
              <p id="so-items-error" className="text-xs text-red-500">{errors.items.root?.message ?? errors.items.message}</p>
            )}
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
