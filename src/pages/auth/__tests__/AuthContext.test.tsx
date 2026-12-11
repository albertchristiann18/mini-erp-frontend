/// <reference types="vitest/jsdom" />

import { act, renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useAuth } from '../../../contexts/AuthContext'
import { AuthProvider } from '../../../contexts/AuthProvider'
import * as authApi from '../../../api/auth'
import { activateSession, getActiveSession, readSessionTokens, saveSessionTokens } from '../../../lib/authSession'

vi.mock('../../../api/auth', () => ({ getMe: vi.fn(), login: vi.fn() }))
beforeEach(() => vi.stubGlobal('localStorage', jsdom.window.localStorage))
afterEach(() => vi.unstubAllGlobals())

const credentials = { access: 'fixture-access', refresh: 'fixture-refresh' }
const profile = {
  id: 1, username: 'operator', email: '', is_staff: false,
  company_id: null, company_name: null, role: null,
}

function renderAuth() {
  const cache = new QueryClient()
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={cache}><AuthProvider>{children}</AuthProvider></QueryClientProvider>
  )
  return { cache, ...renderHook(useAuth, { wrapper }) }
}

it('discards profile and query data when the browser changes sessions', async () => {
  activateSession(getActiveSession(), credentials)
  vi.mocked(authApi.getMe).mockResolvedValue(profile)
  const { result, cache } = renderAuth()
  await waitFor(() => expect(result.current.user).toEqual(profile))
  cache.setQueryData(['account-data'], 'old account data')

  act(() => {
    localStorage.setItem('auth-session', 'other-tab-session')
    window.dispatchEvent(new StorageEvent('storage', { key: 'auth-session', storageArea: localStorage }))
  })

  expect(result.current.user).toBeNull()
  expect(result.current.tokens).toBeNull()
  expect(cache.getQueryData(['account-data'])).toBeUndefined()
})

it('keeps credentials scoped to a session after logout and allows fresh sign-in', async () => {
  const session = activateSession(getActiveSession(), credentials)
  vi.mocked(authApi.getMe).mockResolvedValue(profile)
  vi.mocked(authApi.login).mockResolvedValue(credentials)
  const { result } = renderAuth()
  await waitFor(() => expect(result.current.user).toEqual(profile))

  act(() => result.current.logout())
  expect(saveSessionTokens(session, credentials)).toBe(false)
  expect(readSessionTokens(session)).toBeNull()
  expect(result.current.user).toBeNull()

  await act(() => result.current.login('operator', 'fixture-password'))
  expect(result.current.user).toEqual(profile)
})
