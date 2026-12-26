import { useState } from 'react'
import { flushSync } from 'react-dom'
import { dateFieldError } from '../lib/dateFieldError'
import type { ApiError } from '../lib/errors'
import { wibFieldValue, wibToIso } from '../lib/wibTime'

/**
 * State for the "when did this happen" field of an action. Prefilled to now, and prefilled
 * again each time `active` turns true, so an old choice never carries into new work.
 */
export function useActionDate(id: string, active = true) {
  const [prefill, setPrefill] = useState(() => wibFieldValue())
  const [value, setValue] = useState(prefill)
  const [error, setError] = useState<string>()
  const [wasActive, setWasActive] = useState(active)

  function reset() {
    const now = wibFieldValue()
    setPrefill(now)
    setValue(now)
    setError(undefined)
  }

  if (active !== wasActive) {
    setWasActive(active)
    if (active) reset()
  }

  function showError(message: string) {
    // The error must be in the DOM before focus, so it is read out with the field.
    flushSync(() => setError(message))
    document.getElementById(id)?.focus()
  }

  return {
    field: { id, value, error, onChange: (next: string) => { setValue(next); setError(undefined) } },
    reset,
    /** What to add to the request, or null (error shown) when the field cannot be sent. */
    read(): { occurred_at?: string } | null {
      const untouched = value === prefill
      const occurred_at = untouched ? undefined : wibToIso(value)
      if (!untouched && !occurred_at) {
        showError('Enter a date and time.')
        return null
      }
      setError(undefined)
      // Untouched means "now" on the server; the field's "now" has lost its seconds.
      return occurred_at ? { occurred_at } : {}
    },
    /** True when the failure was about the date and is now shown under the field. */
    fail(failure: unknown, closedMonth?: string) {
      const message = dateFieldError(failure as ApiError, closedMonth)
      if (message) showError(message)
      return !!message
    },
  }
}
