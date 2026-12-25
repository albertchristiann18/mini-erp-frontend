import type { ComponentProps } from 'react'
import { FormField } from '../../components/ui/form'
import { Input } from '../../components/ui/input'
import { ErrorState, Loading } from '../../components/ui/queryPrimitives'
import type { useRecapTransfer } from '../../hooks/finance/useRecapTransfer'
import { cn, formatIDR } from '../../lib/utils'
import { purposeOptions } from './recapOptions'

const selectClass = 'h-9 w-full rounded-md border bg-background px-2 text-sm'

type Transfer = ReturnType<typeof useRecapTransfer>

interface RecapSelectProps extends ComponentProps<'select'> {
  label: string
}

export function RecapSelect({ label, ...props }: RecapSelectProps) {
  return (
    <label className="grid gap-1 text-sm">
      {label}
      <select className={selectClass} {...props} />
    </label>
  )
}

export function RecapDestination({ transfer, ...props }: ComponentProps<'select'> & { transfer: Transfer }) {
  const { destinations, destinationOptions, accountLabel } = transfer
  return (
    <>
      <RecapSelect label="Destination account" {...props}>
        <option value="">Select an account</option>
        {destinationOptions.map(account => <option value={account.id} key={account.id}>{accountLabel(account)}</option>)}
      </RecapSelect>
      {destinations.isLoading && <Loading className="py-1" />}
      {destinations.isError && <ErrorState className="gap-2 py-1" error={destinations.error} onRetry={destinations.refetch} />}
      {destinations.data && !destinationOptions.length && <p className="text-sm text-muted-foreground">No other active accounts.</p>}
    </>
  )
}

export function RecapPurpose({ error, ...props }: ComponentProps<'select'> & { error?: string }) {
  return (
    <FormField label="Purpose" htmlFor="recap-purpose" error={error}>
      <select id="recap-purpose" className={selectClass} aria-invalid={!!error} aria-describedby={error ? 'recap-purpose-error' : undefined} {...props}>
        <option value="">Select a purpose</option>
        {purposeOptions.map(option => <option value={option.id} key={option.id}>{option.name}</option>)}
      </select>
    </FormField>
  )
}

function StockOwed({ hasMoment, balance }: Pick<Transfer, 'hasMoment' | 'balance'>) {
  if (!hasMoment) return <p className="text-muted-foreground">Choose a date and time to see the amount owed.</p>
  if (balance.isLoading) return <Loading className="py-2" />
  if (balance.error) return <ErrorState className="gap-2 py-0" error={balance.error} onRetry={balance.refetch} />
  if (!balance.data) return null
  const owed = balance.data.stock_owed
  return <p>{Number(owed) > 0 ? `Amount owed: ${formatIDR(owed)}` : 'Nothing owed'}</p>
}

export function RecapAmount({ transfer, error, ...props }: ComponentProps<'input'> & { transfer: Transfer; error?: string }) {
  return (
    <div className={cn('grid items-start gap-3', transfer.payBack && 'sm:grid-cols-2')}>
      <FormField label="Amount" htmlFor="recap-amount" error={error}>
        <Input id="recap-amount" inputMode="decimal" aria-invalid={!!error} aria-describedby={error ? 'recap-amount-error' : undefined} {...props} />
      </FormField>
      {transfer.payBack && (
        <div aria-live="polite" className="text-sm sm:pt-6">
          <StockOwed hasMoment={transfer.hasMoment} balance={transfer.balance} />
        </div>
      )}
    </div>
  )
}
