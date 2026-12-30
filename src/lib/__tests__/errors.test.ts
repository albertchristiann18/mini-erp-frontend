import { describe, it, expect } from 'vitest'
import { normalizeError, serverMessage } from '../errors'
import type { ApiError } from '../errors'

describe('normalizeError', () => {
  it('maps DRF detail string to message', () => {
    const axiosError = {
      response: {
        status: 400,
        data: { detail: 'Not found.' },
      },
      message: 'Request failed with status code 400',
    }

    const result: ApiError = normalizeError(axiosError)

    expect(result).toEqual({
      status: 400,
      message: 'Not found.',
    })
  })

  it('maps DRF field-dict to fieldErrors', () => {
    const axiosError = {
      response: {
        status: 422,
        data: {
          email: ['This field is required.'],
          password: ['Too short.', 'Must contain a number.'],
        },
      },
      message: 'Request failed with status code 422',
    }

    const result: ApiError = normalizeError(axiosError)

    expect(result.status).toBe(422)
    expect(result.fieldErrors).toEqual({
      email: 'This field is required.',
      password: 'Too short.',
    })
    expect(result.message).toBe('Validation failed.')
  })

  it('maps DRF non_field_errors array to message', () => {
    const axiosError = {
      response: {
        status: 400,
        data: { non_field_errors: ['Unable to log in with provided credentials.'] },
      },
      message: 'Request failed with status code 400',
    }

    const result: ApiError = normalizeError(axiosError)

    expect(result).toEqual({
      status: 400,
      message: 'Unable to log in with provided credentials.',
    })
  })

  it('maps network error (no response) to status 0 and friendly message', () => {
    const networkError = {
      response: undefined,
      code: 'ERR_NETWORK',
      message: 'Network Error',
    }

    const result: ApiError = normalizeError(networkError)

    expect(result.status).toBe(0)
    expect(result.message).toBe('Network error. Please check your connection.')
  })

  it('maps timeout error to status 0 and friendly message', () => {
    const timeoutError = {
      response: undefined,
      code: 'ECONNABORTED',
      message: 'timeout of 10000ms exceeded',
    }

    const result: ApiError = normalizeError(timeoutError)

    expect(result.status).toBe(0)
    expect(result.message).toBe('Request timed out. Please try again.')
  })

  it('preserves optional code field when present in DRF response', () => {
    const axiosError = {
      response: {
        status: 403,
        data: { detail: 'Permission denied.', code: 'permission_denied' },
      },
      message: 'Request failed with status code 403',
    }

    const result: ApiError = normalizeError(axiosError)

    expect(result).toEqual({
      status: 403,
      message: 'Permission denied.',
      code: 'permission_denied',
    })
  })

  it('keeps the code and ids of a duplicate order number rejection', () => {
    const data = { code: 'duplicate_order_number', order_id: 'o9', order_number: 'SO-0009' }

    expect(normalizeError({ response: { status: 409, data } })).toEqual({
      status: 409,
      message: 'Validation failed.',
      code: 'duplicate_order_number',
      fieldErrors: { order_id: 'o9', order_number: 'SO-0009' },
      body: data,
    })
  })

  it('uses a text error as the message and keeps the body', () => {
    const data = { error: 'Cannot delete category', products: [{ name: 'Dress', sku_code: 'D-1' }], code: 'linked' }
    const result = normalizeError({ response: { status: 409, data } })

    expect(result.message).toBe('Cannot delete category')
    expect(result.fieldErrors?.error).toBe('Cannot delete category')
    expect(result.body).toEqual(data)
    expect(serverMessage(result, 'fallback')).toBe('Cannot delete category')
  })

  it('keeps a code sent on its own', () => {
    expect(normalizeError({ response: { status: 409, data: { code: 'duplicate_order_number' } } })).toEqual({
      status: 409, message: 'An unexpected error occurred.', code: 'duplicate_order_number',
    })
  })

  it('reads the message out of nested list errors, skipping the rows that passed', () => {
    const axiosError = {
      response: { status: 400, data: { items: [{}, { quantity: ['A valid integer is required.'] }] } },
    }

    expect(normalizeError(axiosError).fieldErrors).toEqual({ items: 'A valid integer is required.' })
  })
})

describe('a refused list payload', () => {
  it('names each refused item and field, skipping the items that passed', () => {
    const data = [
      {},
      { description: ['Ensure this field has at least 25 characters.'], name: ['This field is required.'] },
      { variants: [{}, { base_price: ['A valid number is required.'] }] },
      { non_field_errors: ['Invalid data.'] },
    ]
    const result = normalizeError({ response: { status: 400, data } })

    expect(serverMessage(result)).toBe(
      'Item 2: description: Ensure this field has at least 25 characters. Item 2: name: This field is required. '
      + 'Item 3: base_price: A valid number is required. Item 4: Invalid data.',
    )
  })
})

it('explains a refusal that carries only the closed-month code', () => {
  expect(normalizeError({ response: { status: 409, data: { code: 'period_closed' } } })).toEqual({
    status: 409, code: 'period_closed', message: 'This date is in a closed month. Choose a date in an open month.',
  })
})
