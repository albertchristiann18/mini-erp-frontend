import { useEffect, useRef, useState, useCallback } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { AuthUser } from '../types/auth'
import * as authApi from '../api/auth'
import { activateSession, expireSession, getActiveSession, getTabSession, onSessionEnd, readSessionTokens, sessionEnded, signOut } from '../lib/authSession'
import { AuthContext } from './AuthContext'

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient()
  const [user, setUser] = useState<AuthUser | null>(null)
  const [tokens, setTokens] = useState(() => readSessionTokens(getTabSession()))
  const [isLoading, setIsLoading] = useState(tokens !== null)
  const loginAttempt = useRef(0)

  const clearSessionState = useCallback(() => {
    queryClient.clear()
    setTokens(null)
    setUser(null)
    setIsLoading(false)
  }, [queryClient])

  useEffect(() => {
    let mounted = true
    const stopListening = onSessionEnd(clearSessionState)
    const session = getTabSession()
    Promise.resolve()
      .then(() => mounted && readSessionTokens(session, true) ? authApi.getMe() : null)
      .then((me) => {
        if (!mounted || session !== getTabSession()) return
        if (me && readSessionTokens(session)) setUser(me)
        else clearSessionState()
      })
      .catch(() => {
        if (mounted && session === getTabSession()) {
          expireSession(session)
          clearSessionState()
        }
      })
      .finally(() => {
        if (mounted && session === getTabSession()) setIsLoading(false)
      })
    return () => {
      mounted = false
      stopListening()
    }
  }, [clearSessionState])

  const login = useCallback(async (username: string, password: string) => {
    const attempt = ++loginAttempt.current
    const previous = getActiveSession()
    const newTokens = await authApi.login(username, password)
    if (attempt !== loginAttempt.current) throw sessionEnded
    const session = activateSession(previous, newTokens)
    clearSessionState()
    try {
      const me = await authApi.getMe()
      const currentTokens = readSessionTokens(session)
      if (!currentTokens) throw sessionEnded
      setTokens(currentTokens)
      setUser(me)
    } catch (error) {
      expireSession(session)
      throw error
    }
  }, [clearSessionState])

  const logout = useCallback(() => {
    signOut()
    clearSessionState()
  }, [clearSessionState])

  const refreshUser = useCallback(async () => {
    const session = getTabSession()
    const me = await authApi.getMe()
    if (!readSessionTokens(session)) throw sessionEnded
    setUser(me)
  }, [])

  return (
    <AuthContext.Provider value={{ user, tokens, isLoading, login, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  )
}
