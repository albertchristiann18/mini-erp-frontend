import { useEffect, useState, useCallback } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { AuthUser, AuthTokens } from '../types/auth'
import * as authApi from '../api/auth'
import { AuthContext } from './AuthContext'

function parseStoredTokens(raw: string | null): AuthTokens | null {
  try {
    return raw ? JSON.parse(raw) as AuthTokens : null
  } catch {
    return null
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient()
  const [user, setUser] = useState<AuthUser | null>(null)
  const [tokens, setTokens] = useState(() => parseStoredTokens(localStorage.getItem('tokens')))
  const [restoreSession] = useState(Boolean(tokens))
  const [isLoading, setIsLoading] = useState(restoreSession)

  // On mount, restore session from localStorage
  useEffect(() => {
    if (!restoreSession) {
      const raw = localStorage.getItem('tokens')
      if (raw && !parseStoredTokens(raw)) {
        localStorage.removeItem('tokens')
      }
      return
    }
    authApi.getMe()
      .then(setUser)
      .catch(() => {
        localStorage.removeItem('tokens')
        setTokens(null)
      })
      .finally(() => setIsLoading(false))
  }, [restoreSession])

  const login = useCallback(async (username: string, password: string) => {
    const newTokens = await authApi.login(username, password)
    localStorage.setItem('tokens', JSON.stringify(newTokens))
    setTokens(newTokens)
    const me = await authApi.getMe()
    setUser(me)
  }, [])

  const logout = useCallback(() => {
    localStorage.removeItem('tokens')
    queryClient.clear()
    setTokens(null)
    setUser(null)
  }, [queryClient])

  const refreshUser = useCallback(async () => {
    const me = await authApi.getMe()
    setUser(me)
  }, [])

  return (
    <AuthContext.Provider value={{ user, tokens, isLoading, login, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  )
}
