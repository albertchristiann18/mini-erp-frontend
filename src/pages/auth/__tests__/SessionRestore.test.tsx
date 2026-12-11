/// <reference types="vitest/jsdom" />

import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { getMe } from '../../../api/auth'
import { ProtectedRoute } from '../../../components/ProtectedRoute'
import { AuthProvider } from '../../../contexts/AuthProvider'

vi.mock('../../../api/auth', () => ({ getMe: vi.fn() }))

const storedTokens = JSON.stringify({ access: 'test-access', refresh: 'test-refresh' })

function renderProtectedPage() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <AuthProvider>
        <MemoryRouter>
          <Routes>
            <Route path="/login" element={<h1>Sign in</h1>} />
            <Route element={<ProtectedRoute />}>
              <Route path="/" element={<h1>Dashboard</h1>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.stubGlobal('localStorage', jsdom.window.localStorage)
  localStorage.clear()
  vi.mocked(getMe).mockReset()
})
afterEach(() => vi.unstubAllGlobals())

it('opens the protected page after verifying the stored session', async () => {
  localStorage.setItem('tokens', storedTokens)
  vi.mocked(getMe).mockResolvedValue({
    id: 1, username: 'operator', email: '', is_staff: false,
    company_id: null, company_name: null, role: null,
  })

  renderProtectedPage()

  expect(screen.getByText('Loading...')).toBeInTheDocument()
  expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument()
})

it('clears a rejected stored session and prompts for sign-in', async () => {
  localStorage.setItem('tokens', storedTokens)
  vi.mocked(getMe).mockRejectedValue(new Error('Session expired'))

  renderProtectedPage()

  expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
  expect(localStorage.getItem('tokens')).toBeNull()
})

it('clears malformed stored tokens without requesting the profile', async () => {
  localStorage.setItem('tokens', 'invalid-json')

  renderProtectedPage()

  expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
  expect(localStorage.getItem('tokens')).toBeNull()
  expect(getMe).not.toHaveBeenCalled()
})
