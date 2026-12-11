import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { PropsWithChildren } from 'react'
import { afterAll, afterEach, beforeAll, vi } from 'vitest'
import client from '../api/client'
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

export function createQueryWrapper() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return function QueryWrapper({ children }: PropsWithChildren) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>
  }
}
