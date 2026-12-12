import { useState } from 'react'
import type { AriaAttributes, ReactNode } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { Button } from '../../components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '../../components/ui/dialog'
import { Input } from '../../components/ui/input'
import { useSaveFinanceOpenings } from '../../hooks/api/useRecap'
import type { FinanceCashAccount } from '../../types/finance'

const workbook = z.instanceof(File, { message: 'Choose a previous workbook.' })
  .refine(file => /\.xlsx$/i.test(file.name), 'Choose an .xlsx workbook.')
  .refine(file => file.size > 0 && file.size <= 25 * 1024 * 1024, 'Choose a workbook between 1 byte and 25 MB.')

const formFields = z.object({
  period: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Choose an opening period.'),
  cash_account: z.string(),
})

interface OpeningsSetupFormProps {
  entity: string
  latestPeriod: string
  accounts: FinanceCashAccount[]
}

interface OpeningFieldProps {
  id: string
  label: string
  description?: string
  error?: string
  children: (props: { id: string } & Pick<AriaAttributes, 'aria-invalid' | 'aria-describedby'>) => ReactNode
}

function OpeningField({ id, label, description, error, children }: OpeningFieldProps) {
  const helpId = `${id}-help`
  const errorId = `${id}-error`
  const describedBy = [description && helpId, error && errorId].filter(Boolean).join(' ') || undefined
  return (
    <div className="grid gap-1">
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      {children({ id, 'aria-invalid': !!error, 'aria-describedby': describedBy })}
      {description && <p id={helpId} className="text-sm text-muted-foreground">{description}</p>}
      {error && <p id={errorId} role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  )
}

export function OpeningsSetupForm({ entity, latestPeriod, accounts }: OpeningsSetupFormProps) {
  const [file, setFile] = useState<File>()
  const [confirming, setConfirming] = useState(false)
  const save = useSaveFinanceOpenings()
  const { register, handleSubmit, formState: { errors }, clearErrors, setError } = useForm({
    resolver: zodResolver(formFields.refine(
      ({ period }) => period >= '0001-02' && period <= latestPeriod,
      { path: ['period'], message: 'Choose a completed opening period.' },
    )),
    defaultValues: { period: latestPeriod, cash_account: '' },
  })
  const fieldErrors = save.error?.fieldErrors
  const periodError = errors.period?.message ?? fieldErrors?.period
  const fileError = errors.root?.file?.message ?? fieldErrors?.file
  const cashAccountError = fieldErrors?.cash_account ?? fieldErrors?.accounts
  const otherError = save.error && (fieldErrors?.entity ?? fieldErrors?.fresh_start
    ?? (save.error.status === 409
      ? 'Opening balances were changed or locked. Reopen this page to see the saved balances.'
      : !periodError && !fileError && !cashAccountError ? save.error.message : undefined))

  const upload = handleSubmit(({ period, cash_account }) => {
    save.reset()
    const result = workbook.safeParse(file)
    if (!result.success) {
      setError('root.file', { message: result.error.issues[0]?.message })
      return
    }
    save.mutate({ entity, period, file: result.data, cash_account })
  })

  const confirm = handleSubmit(({ period }) => {
    setConfirming(false)
    save.mutate({ entity, period, fresh_start: true })
  })

  return (
    <form className="max-w-xl space-y-4" onSubmit={upload} noValidate>
      <fieldset disabled={save.isPending} className="grid gap-4">
        <OpeningField id="opening-period" label="Opening period" error={periodError}>
          {field => (
            <Input
              {...field} type="month" min="0001-02" max={latestPeriod}
              {...register('period', { onChange: () => save.reset() })}
            />
          )}
        </OpeningField>
        <OpeningField id="openings-file" label="Previous workbook" error={fileError}>
          {field => (
            <Input
              {...field} type="file" accept=".xlsx"
              onChange={event => {
                setFile(event.target.files?.[0])
                clearErrors('root.file')
                save.reset()
              }}
            />
          )}
        </OpeningField>
        <OpeningField
          id="opening-cash-account"
          label="Cash account for total"
          error={cashAccountError}
          description="Select an account only to assign the entire Cash total. Leave automatic when the workbook lists balances by account name."
        >
          {field => (
            <select
              {...field}
              className="h-9 rounded-md border bg-background px-2 text-sm"
              {...register('cash_account', { onChange: () => save.reset() })}
            >
              <option value="">Automatic</option>
              {accounts.map(account => (
                <option value={account.id} key={account.id}>
                  {account.name}{account.is_active ? '' : ' (Archived)'}
                </option>
              ))}
            </select>
          )}
        </OpeningField>
        <div className="flex flex-wrap gap-2">
          <Button type="submit">Upload workbook</Button>
          <Button type="button" variant="outline" onClick={handleSubmit(() => {
            save.reset()
            setConfirming(true)
          })}>Fresh start</Button>
        </div>
      </fieldset>
      {save.isPending && <p role="status" className="text-sm text-muted-foreground">Saving opening balances…</p>}
      {otherError && <p role="alert" className="text-sm text-destructive">{otherError}</p>}
      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent aria-describedby="fresh-start-description">
          <DialogHeader><DialogTitle>Confirm fresh start</DialogTitle></DialogHeader>
          <p id="fresh-start-description">Save zero opening balances for this entity?</p>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setConfirming(false)}>Cancel</Button>
            <Button type="button" onClick={confirm}>Confirm fresh start</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </form>
  )
}
