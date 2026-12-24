import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useFinanceCutoff, useFinanceScopeOptions } from '../api/useRecap'
import type { FinanceScope, RecapFilters } from '../../types/finance'
import { currentPeriod, shiftPeriod } from './financePeriod'

const month = /^\d{4}-(0[1-9]|1[0-2])$/
const scopePattern = /^(company|(entity|brand):[^:]+)$/

export function useRecapFilters() {
  const [search, setSearch] = useSearchParams()
  const scopes = useFinanceScopeOptions()
  const scopeParam = search.get('scope')
  const selectedScope = scopeParam && scopePattern.test(scopeParam) ? scopeParam as FinanceScope : undefined
  const firstEntity = scopes.data?.entities[0]
  const scope = selectedScope ?? (firstEntity ? `entity:${firstEntity.id}` : 'company')
  const requestedEntity = search.get('entity') || undefined
  const entity = scope.startsWith('entity:')
    ? requestedEntity === scope.slice(7) ? requestedEntity : undefined
    : scopes.data?.entities.some(option => option.id === requestedEntity && (scope === 'company' || option.brand_id === scope.slice(6))) ? requestedEntity : undefined
  const periodParam = search.get('period') ?? ''
  const hasPeriod = month.test(periodParam)
  const from = search.get('from')
  const to = search.get('to')
  const [editedRange, setEditedRange] = useState({ from: false, to: false })
  const needsFrom = !from && !editedRange.from
  const needsTo = !to && !editedRange.to
  const cutoff = useFinanceCutoff(!hasPeriod || needsFrom || needsTo)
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
      if (needsFrom) next.set('from', shiftPeriod(defaultPeriod, -11))
      if (needsTo) next.set('to', defaultPeriod)
    }
    if (next.toString() !== search.toString()) setSearch(next, { replace: true })
  }, [defaultPeriod, needsFrom, needsTo, period, ready, scope, search, setSearch])

  const filters: RecapFilters = {
    scope,
    period,
    entity,
    page: Number.isSafeInteger(page) && page > 0 ? page : 1,
    date_from: search.get('date_from') || undefined,
    date_to: search.get('date_to') || undefined,
    account: search.get('account') || undefined,
    category: search.get('category') || undefined,
    subcategory: search.get('subcategory') || undefined,
    direction: search.get('direction') || undefined,
  }

  function updateFilter(key: keyof RecapFilters, value: string, clearAccount = false) {
    setSearch(current => {
      const next = new URLSearchParams(current)
      if (value) next.set(key, value)
      else next.delete(key)
      if (key !== 'page') next.delete('page')
      if (key === 'scope') {
        next.delete('account')
        next.delete('entity')
      }
      if (key === 'category') next.delete('subcategory')
      if (clearAccount) next.delete('account')
      return next
    })
  }

  function updateRange(key: 'from' | 'to', value: string) {
    setEditedRange(current => ({ ...current, [key]: true }))
    setSearch(current => {
      const next = new URLSearchParams(current)
      next.set(key, value)
      return next
    })
  }

  const registerReady = ready && (!requestedEntity || scope.startsWith('entity:') || !!scopes.data)
  return { filters, updateFilter, updateRange, from, to, needsRangeDefaults: needsFrom || needsTo, scopes, cutoff, ready, registerReady }
}
