import { useEffect } from 'react'
import type { UseFormReturn } from 'react-hook-form'
import { useFinanceCashAccounts, useIntercompanyBalance } from '../api/useRecap'
import type { ApiError } from '../../lib/errors'
import { formatIDR } from '../../lib/utils'
import { wibInstant } from '../../lib/wibTime'
import type { FinanceCashAccount, FinanceScopeOptions, RecapWrite } from '../../types/finance'

export const momentPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?$/

export interface RecapFields {
  cash_account: string
  occurred_at: string
  category: string
  subcategory: string
  direction: 'IN' | 'OUT'
  to_account: string
  purpose: '' | NonNullable<RecapWrite['purpose']>
  label: string
  amount: string
}

// The backend can also refuse for a later pay back, and `owed` is then that pay back's figure.
function refusalMessage(owed: string | undefined) {
  if (owed === undefined) return 'This is more than the stock amount owed.'
  return Number(owed) > 0
    ? `Too much: only ${formatIDR(owed as `${number}`)} of stock debt can be covered, counting later pay backs.`
    : 'Too much: no stock debt can be covered, counting later pay backs.'
}

/** Everything about a Recap transfer that depends on which entities own the two accounts. */
export function useRecapTransfer(
  form: UseFormReturn<RecapFields>,
  accounts: FinanceCashAccount[],
  entities: FinanceScopeOptions['entities'],
  isEdit: boolean,
) {
  const { watch, setValue, setError, clearErrors, getFieldState } = form
  const [category, cashAccount, toAccount, purpose, moment] =
    watch(['category', 'cash_account', 'to_account', 'purpose', 'occurred_at'])
  const isNewTransfer = !isEdit && category === 'TRANSFER'
  const destinations = useFinanceCashAccounts(undefined, isNewTransfer)

  const entityOf = (list: FinanceCashAccount[], id: string) => list.find(account => account.id === id)?.business_entity_id
  function crossesEntities(from: string, to: string) {
    const source = entityOf(accounts, from)
    const target = entityOf(destinations.data ?? [], to)
    return !!source && !!target && source !== target
  }
  const accountLabel = (account: FinanceCashAccount) => {
    const owner = entities.find(entity => entity.id === account.business_entity_id)?.name
    return owner ? `${account.name} · ${owner}` : account.name
  }

  const crossEntity = isNewTransfer && crossesEntities(cashAccount, toAccount)
  const payBack = crossEntity && purpose === 'PAY_BACK_STOCK'
  const hasMoment = momentPattern.test(moment)
  const balance = useIntercompanyBalance({
    from_entity: entityOf(accounts, cashAccount) ?? '',
    to_entity: entityOf(destinations.data ?? [], toAccount) ?? '',
    as_of: wibInstant(moment),
  }, payBack && hasMoment)

  useEffect(() => {
    if (crossEntity) return
    setValue('purpose', '')
    clearErrors('purpose')
  }, [crossEntity, setValue, clearErrors])

  // A refusal describes the values that were sent, so it goes once one of them changes.
  useEffect(() => {
    if (getFieldState('amount').error?.type === 'stock_owed') clearErrors('amount')
  }, [moment, cashAccount, toAccount, purpose, getFieldState, clearErrors])

  /** Shows an `exceeds_stock_owed` refusal on the amount; false for any other error. */
  function showStockRefusal(error: ApiError) {
    if (error.code !== 'exceeds_stock_owed') return false
    setError('amount', { type: 'stock_owed', message: refusalMessage(error.fieldErrors?.owed) })
    return true
  }

  return {
    destinations,
    destinationOptions: (destinations.data ?? []).filter(account => account.is_active && account.id !== cashAccount),
    accountLabel,
    crossesEntities,
    crossEntity,
    payBack,
    hasMoment,
    balance,
    showStockRefusal,
  }
}
