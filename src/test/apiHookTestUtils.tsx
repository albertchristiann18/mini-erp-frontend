import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { PropsWithChildren } from 'react'
import { afterAll, afterEach, beforeAll, beforeEach, vi } from 'vitest'
import client from '../api/client'
import { AuthContext } from '../contexts/AuthContext'
import { server } from './mswServer'

export const apiBaseUrl = client.defaults.baseURL

export function registerApiServer(onUnhandledRequest: 'error' | 'warn' = 'error') {
  const savedAdapter = client.defaults.adapter
  beforeAll(() => {
    // Use the Node adapter for MSW in jsdom, where Axios otherwise uses XHR.
    client.defaults.adapter = 'http'
    // Shim storage for Axios interceptors in jsdom, with no session tokens.
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => undefined,
      removeItem: () => undefined,
      clear: () => undefined,
    })
    server.listen({ onUnhandledRequest })
  })
  afterEach(() => server.resetHandlers())
  afterAll(() => {
    client.defaults.adapter = savedAdapter
    server.close()
    vi.unstubAllGlobals()
  })
}

export function registerBrowserBlobServer(access: string) {
  const createObjectURL = vi.fn<(blob: Blob) => string>()
  const revokeObjectURL = vi.fn()

  registerApiServer()
  beforeAll(() => {
    // Axios supports Blob responses through the browser adapter.
    client.defaults.adapter = 'xhr'
    vi.stubGlobal('URL', Object.assign(class extends URL {}, { createObjectURL, revokeObjectURL }))
    vi.stubGlobal('localStorage', {
      ...localStorage,
      getItem: (key: string) => key === 'tokens' ? JSON.stringify({ access }) : null,
    })
  })
  beforeEach(() => {
    createObjectURL.mockClear()
    revokeObjectURL.mockClear()
  })

  return { createObjectURL, revokeObjectURL }
}

export function createQueryWrapper() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return function QueryWrapper({ children }: PropsWithChildren) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>
  }
}

/** A query wrapper with a signed-in staff user. Call once per render, not inside a wrapper. */
export function createAuthQueryWrapper(role: string | null = null) {
  const QueryWrapper = createQueryWrapper()
  return function AuthQueryWrapper({ children }: PropsWithChildren) {
    return (
      <AuthContext.Provider value={{
        user: { id: 1, username: 'operator', email: '', is_staff: true, company_id: 'c1', company_name: 'Co', role },
        tokens: null, isLoading: false, login: vi.fn(), logout: vi.fn(), refreshUser: vi.fn(),
      }}>
        <QueryWrapper>{children}</QueryWrapper>
      </AuthContext.Provider>
    )
  }
}
