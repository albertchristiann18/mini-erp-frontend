import { useState } from 'react'
import type { ComponentProps } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Button } from '../../components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '../../components/ui/dialog'
import { Input } from '../../components/ui/input'
import { useCreateFinanceSubcategory, useSaveRecap } from '../../hooks/api/useRecap'
import type { ApiError } from '../../lib/errors'
import { applyApiErrors } from '../../lib/formHelpers'
import type { FinanceCashAccount, FinanceSubcategory, RecapListing, RecapRow, RecapWrite } from '../../types/finance'
import { categoryOptions, directionOptions, manualDirections } from './recapOptions'

const formSchema = z.object({
  cash_account: z.string().min(1, 'Select a cash account.'),
  occurred_at: z.string().refine(value => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?$/.test(value), 'Enter a date and time.'),
  category: z.string().refine(category => Object.hasOwn(manualDirections, category), 'Select a category.'),
  subcategory: z.string(),
  direction: z.enum(['IN', 'OUT']),
  to_account: z.string(),
  label: z.string().max(255),
  amount: z.string().regex(/^\d{1,16}(\.\d{1,2})?$/, 'Enter a positive amount with up to two decimal places.')
    .refine(amount => /[1-9]/.test(amount), 'Enter a positive amount.'),
}).superRefine((values, context) => {
  if (values.category === 'TRANSFER') return
  if (!values.subcategory) context.addIssue({ code: 'custom', path: ['subcategory'], message: 'Select a subcategory.' })
  if (!manualDirections[values.category]?.includes(values.direction)) {
    context.addIssue({ code: 'custom', path: ['direction'], message: 'Select a direction for this category.' })
  }
})

type RecapFields = z.infer<typeof formSchema>

interface RecapFormProps {
  row?: RecapRow
  period: RecapListing['period']
  accounts: FinanceCashAccount[]
  subcategories: FinanceSubcategory[]
  onClose: () => void
}

interface RecapSelectProps extends ComponentProps<'select'> {
  label: string
}

function RecapSelect({ label, ...props }: RecapSelectProps) {
  return (
    <label className="grid gap-1 text-sm">
      {label}
      <select className="h-9 w-full rounded-md border bg-background px-2" {...props} />
    </label>
  )
}

function localTime(instant: string): string {
  return new Date(Date.parse(instant) + 7 * 60 * 60 * 1000).toISOString().slice(0, 23)
}

export function RecapForm({ row, period, accounts, subcategories, onClose }: RecapFormProps) {
  const save = useSaveRecap()
  const createSubcategory = useCreateFinanceSubcategory()
  const [addingSubcategory, setAddingSubcategory] = useState(false)
  const [subcategoryName, setSubcategoryName] = useState('')
  const [newSubcategory, setNewSubcategory] = useState<FinanceSubcategory>()
  const [saveError, setSaveError] = useState('')
  const transferEdit = row?.category === 'TRANSFER'
  const originalMoment = row ? localTime(row.occurred_at) : ''
  const form = useForm<RecapFields>({
    resolver: zodResolver(formSchema.superRefine((values, context) => {
      if (values.category === 'TRANSFER' && !transferEdit && (!values.to_account || values.to_account === values.cash_account)) {
        context.addIssue({ code: 'custom', path: ['to_account'], message: 'Select another account in this entity.' })
      }
      const moment = Date.parse(`${values.occurred_at}+07:00`)
      if (moment <= Date.parse(period.start) || moment > Date.parse(period.end)) {
        context.addIssue({
          code: 'custom', path: ['occurred_at'], message: 'Choose a date and time inside the selected period.',
        })
      }
    })),
    defaultValues: {
      cash_account: row?.cash_account ?? '',
      occurred_at: originalMoment,
      category: row?.category ?? '',
      subcategory: row?.subcategory ?? '',
      direction: row?.direction ?? 'OUT',
      to_account: '',
      label: row?.label ?? '',
      amount: row?.amount ?? '',
    },
  })
  const { register, setValue, watch, handleSubmit, formState: { errors, isSubmitting } } = form
  const [category, cashAccount, selectedSubcategory] = watch(['category', 'cash_account', 'subcategory'])
  const transfer = category === 'TRANSFER'
  const directions = manualDirections[category] ?? []
  const options = subcategories.filter(subcategory =>
    subcategory.category === category && (subcategory.is_active || subcategory.id === row?.subcategory))
  if (newSubcategory?.category === category && !options.some(option => option.id === newSubcategory.id)) {
    options.push(newSubcategory)
  }

  async function addSubcategory() {
    try {
      const subcategory = await createSubcategory.mutateAsync({ category, name: subcategoryName.trim() })
      setNewSubcategory(subcategory)
      setValue('subcategory', subcategory.id, { shouldValidate: true })
      setAddingSubcategory(false)
      setSubcategoryName('')
    } catch {
      // The mutation's error is displayed beside the inline control.
    }
  }

  async function submit(values: RecapFields) {
    setSaveError('')
    const { cash_account, category, amount, label, direction, subcategory, to_account } = values
    const occurred_at = row && Date.parse(`${values.occurred_at}+07:00`) === Date.parse(row.occurred_at)
      ? row.occurred_at
      : `${values.occurred_at}+07:00`
    const payload: RecapWrite = { cash_account, occurred_at, category, amount, label }
    if (transfer && !transferEdit) payload.to_account = to_account
    if (!transfer) Object.assign(payload, { direction, subcategory })
    try {
      await save.mutateAsync({ id: row?.id, payload })
      onClose()
    } catch (error) {
      const apiError = error as ApiError
      applyApiErrors(form, apiError)
      setSaveError(apiError.status === 409
        ? 'The period is closed or opening balances are missing. Refresh the register before retrying.'
        : apiError.message)
    }
  }

  return (
    <Dialog open onOpenChange={open => { if (!open && !isSubmitting && !createSubcategory.isPending) onClose() }}>
      <DialogContent aria-describedby={undefined}>
        <DialogHeader><DialogTitle>{row ? 'Edit transaction' : 'Add transaction'}</DialogTitle></DialogHeader>
        <form className="grid gap-3" onSubmit={handleSubmit(submit)}>
          <fieldset disabled={isSubmitting || createSubcategory.isPending} className="grid gap-3">
            {!transferEdit && <>
              <RecapSelect label="Cash account" {...register('cash_account')}>
                <option value="">Select an account</option>
                {accounts.filter(account => account.is_active || account.id === row?.cash_account).map(account =>
                  <option value={account.id} key={account.id}>{account.name}</option>)}
              </RecapSelect>
              <RecapSelect label="Category" {...register('category', { onChange: event => {
                setValue('direction', manualDirections[event.target.value]?.[0] ?? 'OUT')
                setValue('subcategory', '')
                setValue('to_account', '')
                setAddingSubcategory(false)
                setSubcategoryName('')
                createSubcategory.reset()
              } })}>
                <option value="">Select a category</option>
                {categoryOptions.filter(option => Object.hasOwn(manualDirections, option.id) && (!row || option.id !== 'TRANSFER')).map(option =>
                  <option value={option.id} key={option.id}>{option.name}</option>)}
              </RecapSelect>
              {transfer ? (
                <RecapSelect label="Destination account" {...register('to_account')}>
                  <option value="">Select an account</option>
                  {accounts.filter(account => account.is_active && account.id !== cashAccount).map(account =>
                    <option value={account.id} key={account.id}>{account.name}</option>)}
                </RecapSelect>
              ) : category && <>
                <RecapSelect label="Direction" {...register('direction')}>
                  {directionOptions.filter(option => directions.some(direction => direction === option.id)).map(option =>
                    <option value={option.id} key={option.id}>{option.name}</option>)}
                </RecapSelect>
                <RecapSelect label="Subcategory" value={selectedSubcategory} {...register('subcategory')}>
                  <option value="">Select a subcategory</option>
                  {options.map(option => <option value={option.id} key={option.id}>{option.name}</option>)}
                </RecapSelect>
                {addingSubcategory ? (
                  <div className="flex items-end gap-2">
                    <label className="grid flex-1 gap-1 text-sm">Subcategory name
                      <Input value={subcategoryName} maxLength={255} onChange={event => setSubcategoryName(event.target.value)} />
                    </label>
                    <Button type="button" variant="outline" onClick={addSubcategory} disabled={!subcategoryName.trim()}>Create subcategory</Button>
                  </div>
                ) : <Button type="button" variant="outline" className="justify-self-start" onClick={() => setAddingSubcategory(true)}>New subcategory</Button>}
                {createSubcategory.isError && (
                  <p role="alert" className="text-sm text-destructive">
                    {createSubcategory.error.fieldErrors?.name ?? createSubcategory.error.message}
                  </p>
                )}
              </>}
            </>}
            <label className="grid gap-1 text-sm">Date and time (WIB)
              <Input type="datetime-local" step="0.001" {...register('occurred_at')} />
            </label>
            <label className="grid gap-1 text-sm">Label<Input {...register('label')} /></label>
            <label className="grid gap-1 text-sm">Amount<Input inputMode="decimal" {...register('amount')} /></label>
          </fieldset>
          {Object.entries(errors).map(([field, error]) =>
            <p key={field} role="alert" className="text-sm text-destructive">{error.message}</p>)}
          {saveError && <p role="alert" className="text-sm text-destructive">{saveError}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={isSubmitting || createSubcategory.isPending}>Cancel</Button>
            <Button type="submit" disabled={isSubmitting || createSubcategory.isPending}>Save</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
