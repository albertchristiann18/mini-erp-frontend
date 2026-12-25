import { useEffect, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Button } from '../../components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '../../components/ui/dialog'
import { Input } from '../../components/ui/input'
import { useCreateFinanceSubcategory, useSaveRecap } from '../../hooks/api/useRecap'
import { useRecapTransfer } from '../../hooks/finance/useRecapTransfer'
import type { RecapFields } from '../../hooks/finance/useRecapTransfer'
import type { ApiError } from '../../lib/errors'
import { applyApiErrors } from '../../lib/formHelpers'
import { wibLocalTime, wibInstant } from '../../lib/wibTime'
import type { FinanceCashAccount, FinanceScopeOptions, FinanceSubcategory, RecapListing, RecapRow, RecapWrite } from '../../types/finance'
import { categoryOptions, directionOptions, manualDirections } from './recapOptions'
import { formSchema } from './recapSchema'
import { RecapAmount, RecapDestination, RecapPurpose, RecapSelect } from './RecapTransferFields'

const conflictMessages: Record<string, string> = {
  period_closed: 'This month is closed for an entity in this transaction. Refresh the register before retrying.',
  openings_required: 'Opening balances are missing for an entity in this transaction. Set them up before retrying.',
}

interface RecapFormProps {
  row?: RecapRow
  period: RecapListing['period']
  accounts: FinanceCashAccount[]
  entities: FinanceScopeOptions['entities']
  subcategories: FinanceSubcategory[]
  onClose: () => void
}

export function RecapForm({ row, period, accounts, entities, subcategories, onClose }: RecapFormProps) {
  const save = useSaveRecap()
  const createSubcategory = useCreateFinanceSubcategory()
  const [addingSubcategory, setAddingSubcategory] = useState(false)
  const [subcategoryName, setSubcategoryName] = useState('')
  const [newSubcategory, setNewSubcategory] = useState<FinanceSubcategory>()
  const [saveError, setSaveError] = useState('')
  const transferEdit = row?.category === 'TRANSFER'
  const originalMoment = row ? wibLocalTime(row.occurred_at) : ''
  const form = useForm<RecapFields>({
    resolver: zodResolver(formSchema.superRefine((values, context) => {
      if (values.category === 'TRANSFER' && !transferEdit && (!values.to_account || values.to_account === values.cash_account)) {
        context.addIssue({ code: 'custom', path: ['to_account'], message: 'Select a different destination account.' })
      }
      if (values.category === 'TRANSFER' && !transferEdit && !values.purpose && transfer.crossesEntities(values.cash_account, values.to_account)) {
        context.addIssue({ code: 'custom', path: ['purpose'], message: 'Select a purpose.' })
      }
      const moment = Date.parse(wibInstant(values.occurred_at))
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
      purpose: '',
      label: row?.label ?? '',
      amount: row?.amount ?? '',
    },
    // Its order is registration order, so a late-mounted purpose would lose; the effect below focuses instead.
    shouldFocusError: false,
  })
  const { register, setValue, getValues, watch, handleSubmit, formState: { errors, isSubmitting, submitCount } } = form
  const transfer = useRecapTransfer(form, accounts, entities, transferEdit)
  const [category, selectedSubcategory] = watch(['category', 'subcategory'])
  const isTransfer = category === 'TRANSFER'
  const invalid = (field: keyof RecapFields) => ({ 'aria-invalid': !!errors[field] })
  const formRef = useRef<HTMLFormElement>(null)

  // Runs after the fieldset is enabled again, so the field can take focus.
  useEffect(() => {
    if (!isSubmitting) formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
  }, [submitCount, isSubmitting])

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
    const occurred_at = row && Date.parse(wibInstant(values.occurred_at)) === Date.parse(row.occurred_at)
      ? row.occurred_at
      : wibInstant(values.occurred_at)
    const payload: RecapWrite = { cash_account, occurred_at, category, amount, label }
    if (isTransfer && !transferEdit) payload.to_account = to_account
    if (!isTransfer) Object.assign(payload, { direction, subcategory })
    if (transfer.crossEntity && values.purpose) payload.purpose = values.purpose
    try {
      await save.mutateAsync({ id: row?.id, payload })
      onClose()
    } catch (error) {
      const apiError = error as ApiError
      if (transfer.showStockRefusal(apiError)) return
      applyApiErrors(form, apiError)
      setSaveError(apiError.status === 409
        ? conflictMessages[apiError.code ?? '']
          ?? 'The period is closed or opening balances are missing. Refresh the register before retrying.'
        : apiError.message)
    }
  }

  return (
    <Dialog open onOpenChange={open => { if (!open && !isSubmitting && !createSubcategory.isPending) onClose() }}>
      <DialogContent aria-describedby={undefined}>
        <DialogHeader><DialogTitle>{row ? 'Edit transaction' : 'Add transaction'}</DialogTitle></DialogHeader>
        <form ref={formRef} className="grid gap-3" onSubmit={handleSubmit(submit)}>
          <fieldset disabled={isSubmitting || createSubcategory.isPending} className="grid gap-3 [&_label]:font-normal">
            {!transferEdit && <>
              <RecapSelect label="Cash account" {...invalid('cash_account')} {...register('cash_account', { onChange: event => {
                // The destination list drops the new source, so the form must forget it too.
                if (event.target.value === getValues('to_account')) setValue('to_account', '')
              } })}>
                <option value="">Select an account</option>
                {accounts.filter(account => account.is_active || account.id === row?.cash_account).map(account =>
                  <option value={account.id} key={account.id}>{transfer.accountLabel(account)}</option>)}
              </RecapSelect>
              <RecapSelect label="Category" {...invalid('category')} {...register('category', { onChange: event => {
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
              {isTransfer ? <>
                <RecapDestination transfer={transfer} {...invalid('to_account')} {...register('to_account')} />
                {transfer.crossEntity && <RecapPurpose error={errors.purpose?.message} {...register('purpose')} />}
              </> : category && <>
                <RecapSelect label="Direction" {...invalid('direction')} {...register('direction')}>
                  {directionOptions.filter(option => directions.some(direction => direction === option.id)).map(option =>
                    <option value={option.id} key={option.id}>{option.name}</option>)}
                </RecapSelect>
                <RecapSelect label="Subcategory" value={selectedSubcategory} {...invalid('subcategory')} {...register('subcategory')}>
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
              <Input type="datetime-local" step="0.001" {...invalid('occurred_at')} {...register('occurred_at')} />
            </label>
            <label className="grid gap-1 text-sm">Label<Input {...invalid('label')} {...register('label')} /></label>
            <RecapAmount transfer={transfer} error={errors.amount?.message} {...register('amount')} />
          </fieldset>
          {Object.entries(errors).filter(([field]) => field !== 'amount' && !(field === 'purpose' && transfer.crossEntity)).map(([field, error]) =>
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
