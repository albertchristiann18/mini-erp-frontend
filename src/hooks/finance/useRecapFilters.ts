import { useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useFinanceCutoff, useFinanceScopeOptions } from '../api/useRecap'
import type { FinanceCutoff, FinanceScope, RecapFilters } from '../../types/finance'

const month = /^\d{4}-(0[1-9]|1[0-2])$/
const scopePattern = /^(company|(entity|brand):[^:]+)$/

function shiftPeriod(period: string, offset: number): string {
  const date = new Date(`${period}-01T00:00:00Z`)
  date.setUTCMonth(date.getUTCMonth() + offset)
  return date.toISOString().slice(0, 7)
}

function currentPeriod(cutoff: FinanceCutoff): string {
  const jakartaNow = new Date(Date.now() + 7 * 60 * 60 * 1000)
  const [date, time] = jakartaNow.toISOString().split('T')
  const pastCutoff = jakartaNow.getUTCDate() > cutoff.cutoff_day
    || (jakartaNow.getUTCDate() === cutoff.cutoff_day && time > `${cutoff.cutoff_time.slice(0, 8)}.000Z`)
  return pastCutoff ? shiftPeriod(date.slice(0, 7), 1) : date.slice(0, 7)
}

export function useRecapFilters() {
  const [search, setSearch] = useSearchParams()
  const scopes = useFinanceScopeOptions()
  const scopeParam = search.get('scope')
  const selectedScope = scopeParam && scopePattern.test(scopeParam) ? scopeParam as FinanceScope : undefined
  const firstEntity = scopes.data?.entities[0]
  const scope = selectedScope ?? (firstEntity ? `entity:${firstEntity.id}` : 'company')
  const periodParam = search.get('period') ?? ''
  const hasPeriod = month.test(periodParam)
  const from = search.get('from')
  const to = search.get('to')
  const cutoff = useFinanceCutoff(!hasPeriod || !from || !to)
  const defaultPeriod = cutoff.data ? currentPeriod(cutoff.data) : ''
  const period = hasPeriod ? periodParam : defaultPeriod
  const page = Number(search.get('page') ?? 1)
  const ready = !!(period && (selectedScope || scopes.data))
  useEffect(() => {
    if (!ready) return
    const next = new URLSearchParams(search)
    next.set('scope', scope)
    next.set('period', period)
    if (defaultPeriod) {
      if (!from) next.set('from', shiftPeriod(defaultPeriod, -11))
      if (!to) next.set('to', defaultPeriod)
    }
    if (next.toString() !== search.toString()) setSearch(next, { replace: true })
  }, [defaultPeriod, from, period, ready, scope, search, setSearch, to])

  const filters: RecapFilters = {
    scope,
    period,
    page: Number.isSafeInteger(page) && page > 0 ? page : 1,
    date_from: search.get('date_from') || undefined,
    date_to: search.get('date_to') || undefined,
    account: search.get('account') || undefined,
    category: search.get('category') || undefined,
    subcategory: search.get('subcategory') || undefined,
    direction: search.get('direction') || undefined,
  }

  function updateFilter(key: keyof RecapFilters, value: string) {
    setSearch(current => {
      const next = new URLSearchParams(current)
      if (value) next.set(key, value)
      else next.delete(key)
      if (key !== 'page') next.delete('page')
      if (key === 'scope') next.delete('account')
      if (key === 'category') next.delete('subcategory')
      return next
    })
  }

  return { filters, updateFilter, scopes, cutoff, ready }
}
