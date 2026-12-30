/**
 * Normalized error shape for all API calls.
 *
 * - status: HTTP status code (0 for network/timeout errors)
 * - message: Human-readable top-level message
 * - fieldErrors: Per-field validation errors (from DRF field-dict)
 * - code: Optional DRF error code string
 * - body: Raw response body of a field-dict reply, for pages that need structured data
 */
export interface ApiError {
  status: number
  message: string
  fieldErrors?: Record<string, string>
  code?: string
  body?: Record<string, unknown>
}

const UNEXPECTED_ERROR = 'An unexpected error occurred.'
export const CLOSED_MONTH = 'This date is in a closed month. Choose a date in an open month.'

// Nested serializer errors (e.g. one list row) arrive as objects; passed rows are {}.
function firstMessage(value: unknown): string | undefined {
  if (typeof value === 'string') return value || undefined
  if (!value || typeof value !== 'object') return undefined
  return Object.values(value).map(firstMessage).find(Boolean)
}

// Every reason in one refused list item, each with its field name.
function itemReasons(value: unknown, field = ''): string[] {
  if (typeof value === 'string') return value ? [field ? `${field}: ${value}` : value] : []
  if (!value || typeof value !== 'object') return []
  return Object.entries(value).flatMap(([key, child]) =>
    itemReasons(child, /^\d+$/.test(key) || key === 'non_field_errors' ? field : key))
}

/**
 * Normalizes an Axios error (or any thrown value) into a consistent ApiError.
 *
 * DRF shapes handled:
 *   - { detail: string }            → message = detail
 *   - { field: [msgs] | string }    → fieldErrors + "Validation failed." message
 *   - { error: string }             → message = error (also kept in fieldErrors.error)
 *   - { non_field_errors: [msgs] }  → message = first error
 *   - [ {}, { field: [msgs] } ]     → message = "Item 2: field: msg" for a refused list payload
 *   - network/timeout (no response) → status 0, friendly message
 */
export function normalizeError(error: unknown): ApiError {
  // Type-narrow for axios-shaped errors
  const axiosLike = error as {
    response?: {
      status: number
      data?: unknown
    }
    code?: string
    message?: string
  }

  // No response → network or timeout error
  if (!axiosLike.response) {
    const code = axiosLike.code ?? ''
    if (code === 'ECONNABORTED' || (axiosLike.message ?? '').toLowerCase().includes('timeout')) {
      return { status: 0, message: 'Request timed out. Please try again.' }
    }
    return { status: 0, message: 'Network error. Please check your connection.' }
  }

  const { status, data } = axiosLike.response

  if (!data || typeof data !== 'object') {
    return { status, message: UNEXPECTED_ERROR }
  }

  if (Array.isArray(data) && data.every(row => row && typeof row === 'object')) {
    const reasons = data.flatMap((row, index) => itemReasons(row).map(reason => `Item ${index + 1}: ${reason}`))
    if (reasons.length) return { status, message: reasons.join(' ') }
  }

  const body = data as Record<string, unknown>

  // { detail: string, code?: string } — standard DRF error
  if (typeof body.detail === 'string') {
    const result: ApiError = { status, message: body.detail }
    if (typeof body.code === 'string') {
      result.code = body.code
    }
    return result
  }

  // { non_field_errors: string[] }
  if (Array.isArray(body.non_field_errors) && body.non_field_errors.length > 0) {
    return { status, message: String(body.non_field_errors[0]) }
  }

  // Field-dict: { field: string[] | string }
  const fieldErrors: Record<string, string> = {}
  let hasFieldErrors = false
  for (const [key, val] of Object.entries(body)) {
    if (key === 'code' && typeof val === 'string') continue
    const message = firstMessage(val)
    if (message) {
      fieldErrors[key] = message
      hasFieldErrors = true
    }
  }
  const code = typeof body.code === 'string' ? { code: body.code } : {}
  if (hasFieldErrors) {
    const message = typeof body.error === 'string' && body.error ? body.error : 'Validation failed.'
    return { status, message, fieldErrors, body, ...code }
  }

  const message = body.code === 'period_closed' ? CLOSED_MONTH : UNEXPECTED_ERROR
  return { status, message, ...code }
}

/** The server's own words: field messages when DRF sent them, else the top-level message. */
export function serverMessage(error: ApiError, fallback = UNEXPECTED_ERROR): string {
  // A server `error` text stands alone: the other keys beside it (products, code) are data.
  const message = error.fieldErrors?.error ?? (Object.values(error.fieldErrors ?? {}).join(' ') || error.message)
  return message === UNEXPECTED_ERROR ? fallback : message
}
