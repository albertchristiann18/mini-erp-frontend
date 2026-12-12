/**
 * MSW integration test: DRF error → real axios interceptor → ApiError → ErrorState renders.
 *
 * Ticket #1 criterion #10: exactly one MSW integration test that exercises the
 * production wiring end-to-end:
 *   MSW intercepts HTTP → real axios client response interceptor maps it to ApiError
 *   → ApiError propagates through useQuery → ErrorState renders message + retry button.
 *
 * The key invariant proven here: `normalizeError` is NOT called by hand in the test;
 * the production interceptor in api/client.ts does the transformation. Catching an
 * ApiError (status + message, no axios internals) confirms the interceptor ran.
 */

import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { http, HttpResponse } from 'msw'
import { useQuery } from '@tanstack/react-query'
import { apiBaseUrl, createQueryWrapper, registerApiServer } from '../../test/apiHookTestUtils'
import { server } from '../../test/mswServer'
import { ErrorState } from '../../components/ui/queryPrimitives'
import client from '../../api/client'
import type { ApiError } from '../errors'

registerApiServer('warn')

/**
 * Component that drives a real `client.get()` inside a useQuery queryFn.
 * The axios response interceptor in api/client.ts normalises the DRF error to ApiError
 * and rejects — no manual normalizeError call anywhere in this component.
 */
function RealClientFetcher({
  url,
  onRetryClick,
}: {
  url: string
  onRetryClick?: () => void
}) {
  const query = useQuery<{ id: number }, ApiError>({
    queryKey: ['msw-integration', url],
    queryFn: () => client.get<{ id: number }>(url).then((r) => r.data),
    retry: false,
  })

  if (query.isLoading) return <div role="status">Loading…</div>
  if (query.isError) {
    return (
      <ErrorState
        error={query.error}
        onRetry={() => {
          onRetryClick?.()
          void query.refetch()
        }}
      />
    )
  }
  return <div>Data loaded</div>
}

describe('DRF error → real axios interceptor → ApiError → ErrorState', () => {
  /**
   * The single required MSW integration test.
   *
   * Proves the full production wiring:
   *  1. MSW intercepts the axios request at the client's baseURL
   *     (http://localhost:8000 when VITE_API_BASE_URL is unset in tests).
   *  2. The real response interceptor in api/client.ts catches the 403, calls
   *     normalizeError(axiosError), and rejects with ApiError ({ status, message }).
   *  3. The ApiError propagates through useQuery to the component's error state.
   *  4. ErrorState renders the DRF `detail` message and a Retry button.
   *
   * Interceptor evidence: the error rendered is { status: 403, message: DRF_MESSAGE }
   * — not a raw AxiosError. If the interceptor had NOT run, useQuery would hold an
   * AxiosError whose `.message` is the raw HTTP status string, not the DRF detail text.
   * Seeing the DRF detail text in the DOM proves normalizeError ran inside the interceptor.
   */
  it('maps DRF detail error through the real interceptor and renders message + retry in ErrorState', async () => {
    const DRF_MESSAGE = 'You do not have permission to perform this action.'
    const onRetryClick = vi.fn()

    server.use(
      http.get('http://localhost:8000/api/resource/', () =>
        HttpResponse.json({ detail: DRF_MESSAGE }, { status: 403 }),
      ),
    )

    const QueryWrapper = createQueryWrapper()
    render(
      <QueryWrapper>
        <RealClientFetcher url="/api/resource/" onRetryClick={onRetryClick} />
      </QueryWrapper>,
    )

    // The interceptor runs normalizeError({ detail }) → ApiError.message = DRF_MESSAGE.
    // ErrorState renders error.message as text — seeing it here proves the interceptor ran.
    await waitFor(() => {
      expect(screen.getByText(DRF_MESSAGE)).toBeInTheDocument()
    })

    // Retry button is present and wired to onRetry
    const retryBtn = screen.getByRole('button', { name: /retry/i })
    expect(retryBtn).toBeInTheDocument()
    fireEvent.click(retryBtn)
    expect(onRetryClick).toHaveBeenCalledTimes(1)

    // The alert role confirms ErrorState rendered (not a loading or success state)
    expect(screen.getByRole('alert')).toBeInTheDocument()
  })
})

describe('ApiError shape from ErrorState component (unit — no MSW)', () => {
  it('ErrorState displays message and retry for a manually-constructed ApiError', () => {
    const apiError: ApiError = {
      status: 0,
      message: 'Network error. Please check your connection.',
    }
    const onRetry = vi.fn()

    render(<ErrorState error={apiError} onRetry={onRetry} />)

    expect(screen.getByText('Network error. Please check your connection.')).toBeInTheDocument()
    const retryButton = screen.getByRole('button', { name: /retry/i })
    fireEvent.click(retryButton)
    expect(onRetry).toHaveBeenCalledTimes(1)
  })
})

describe('expired session recovery at the API client', () => {
  const expired = { access: 'expired-access', refresh: 'original-refresh' }
  const renewed = { access: 'renewed-access', refresh: 'renewed-refresh' }

  beforeEach(() => {
    let stored: string | null = JSON.stringify(expired)
    vi.spyOn(localStorage, 'getItem').mockImplementation(key => key === 'tokens' ? stored : null)
    vi.spyOn(localStorage, 'setItem').mockImplementation((key, value) => {
      if (key === 'tokens') stored = value
    })
    vi.spyOn(localStorage, 'removeItem').mockImplementation(key => {
      if (key === 'tokens') stored = null
    })
  })

  afterEach(() => { vi.restoreAllMocks() })

  it('renews an expired session once and retries both pending requests with the new token', async () => {
    const requestedTokens: Array<string | null> = []
    const refreshRequests = vi.fn()
    let finishRefresh = () => {}
    const resumeRefresh = new Promise<void>(resolve => { finishRefresh = resolve })
    server.use(
      http.get(`${apiBaseUrl}/api/session-resource/:id/`, ({ request, params }) => {
        const authorization = request.headers.get('Authorization')
        requestedTokens.push(authorization)
        return authorization === 'Bearer renewed-access'
          ? HttpResponse.json({ id: params.id })
          : HttpResponse.json({ detail: 'Access expired' }, { status: 401 })
      }),
      http.post(`${apiBaseUrl}/api/token/refresh/`, async ({ request }) => {
        refreshRequests(await request.json())
        await resumeRefresh
        return HttpResponse.json(renewed)
      }),
    )

    const results = Promise.allSettled([
      client.get<{ id: string }>('/api/session-resource/one/'),
      client.get<{ id: string }>('/api/session-resource/two/'),
    ])
    try {
      await waitFor(() => {
        expect(refreshRequests).toHaveBeenCalledWith({ refresh: 'original-refresh' })
        expect(requestedTokens).toEqual(['Bearer expired-access', 'Bearer expired-access'])
      })
    } finally {
      finishRefresh()
      await results
    }
    const responses = await results
    expect(responses.map(response => response.status === 'fulfilled' ? response.value.data : response.reason))
      .toEqual([{ id: 'one' }, { id: 'two' }])
    expect(refreshRequests).toHaveBeenCalledTimes(1)
    expect(requestedTokens.slice(2)).toEqual(['Bearer renewed-access', 'Bearer renewed-access'])
    expect(localStorage.getItem('tokens')).toBe(JSON.stringify(renewed))
  })

  it('clears the session and surfaces the reason when the refresh is rejected', async () => {
    server.use(
      http.get(`${apiBaseUrl}/api/session-resource/`, () =>
        HttpResponse.json({ detail: 'Access expired' }, { status: 401 })),
      http.post(`${apiBaseUrl}/api/token/refresh/`, () =>
        HttpResponse.json({ detail: 'Session was revoked' }, { status: 403 })),
    )
    const originalUrl = window.location.href
    window.history.replaceState(null, '', '/login')
    try {
      await expect(client.get('/api/session-resource/')).rejects.toEqual({
        status: 403, message: 'Session was revoked',
      })
      expect(localStorage.getItem('tokens')).toBeNull()
    } finally {
      window.history.replaceState(null, '', originalUrl)
    }
  })
})
