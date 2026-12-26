import type { ApiError } from './errors'

const CLOSED_MONTH = 'This date is in a closed month. Choose a date in an open month.'

/** The text to show under an action's date field, or undefined when the failure is not about the date. */
export function dateFieldError(error: ApiError, closedMonth = CLOSED_MONTH): string | undefined {
  if (error.code === 'period_closed') return closedMonth
  const { occurred_at, error: reason } = error.fieldErrors ?? {}
  if (occurred_at) return occurred_at
  // shortcut: matches the server's wording, replace when the server sends a field key
  if (reason?.startsWith('Date cannot be')) return reason
}
