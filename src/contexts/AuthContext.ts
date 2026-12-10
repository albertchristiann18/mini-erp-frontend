import { createContext, useContext } from 'react'
import type { AuthTokens, AuthUser } from '../types/auth'

interface AuthContextValue {
  user: AuthUser | null
  tokens: AuthTokens | null
  isLoading: boolean
  login: (username: string, password: string) => Promise<void>
  logout: () => void
  refreshUser: () => Promise<void>
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
