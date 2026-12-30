import type { FinanceScopeOptions } from '../types/finance'

/** What a picker offers: switched-on entities, plus the current value even when switched off. */
export function entityOptions(entities: FinanceScopeOptions['entities'], currentId: string | null) {
  return entities
    .filter(e => e.is_active || e.id === currentId)
    .map(e => ({ id: e.id, label: e.is_active ? e.name : `${e.name} (switched off)` }))
}
