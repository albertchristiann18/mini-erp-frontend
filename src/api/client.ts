import axios from 'axios'
import type { InternalAxiosRequestConfig } from 'axios'
import { normalizeError } from '../lib/errors'
import { expireSession, getTabSession, isCurrentSession, readSessionTokens, saveSessionTokens, sessionEnded } from '../lib/authSession'
import type { AuthTokens } from '../types/auth'

const BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000'

const client = axios.create({
  baseURL: BASE_URL,
  headers: { 'Content-Type': 'application/json' },
})

interface SessionRequest extends InternalAxiosRequestConfig {
  session?: string
  authenticated?: boolean
  retried?: boolean
}

function checkRequestSession(request: SessionRequest) {
  const { session } = request
  if (session && (request.authenticated ? !readSessionTokens(session) : !isCurrentSession(session))) {
    throw sessionEnded
  }
}

client.interceptors.request.use((request: SessionRequest) => {
  if (request.url === '/api/token/') return request

  request.session ??= getTabSession()
  checkRequestSession(request)
  const tokens = readSessionTokens(request.session)
  if (tokens) {
    request.authenticated = true
    request.headers.Authorization = `Bearer ${tokens.access}`
  } else if (request.authenticated) {
    throw sessionEnded
  }
  return request
}, (error: unknown) => { throw error }, { synchronous: true })

let refreshing: { session: string; promise: Promise<void> } | undefined

async function requestRefresh(session: string, tokens: AuthTokens) {
  const before = readSessionTokens(session)
  if (!before) throw sessionEnded
  if (before.access !== tokens.access || before.refresh !== tokens.refresh) return
  try {
    const { data } = await axios.post<{ access: string; refresh?: string }>(`${BASE_URL}/api/token/refresh/`, {
      refresh: tokens.refresh,
    })
    const current = readSessionTokens(session)
    if (!current) throw sessionEnded
    if (current.access !== tokens.access || current.refresh !== tokens.refresh) return
    if (!saveSessionTokens(session, { access: data.access, refresh: data.refresh ?? tokens.refresh })) {
      throw sessionEnded
    }
  } catch (error) {
    const current = readSessionTokens(session)
    if (!current) throw sessionEnded
    if (current.access !== tokens.access || current.refresh !== tokens.refresh) return
    expireSession(session)
    throw normalizeError(error)
  }
}

function refreshSession(session: string, tokens: AuthTokens) {
  if (refreshing?.session === session) return refreshing.promise
  const run = () => requestRefresh(session, tokens)
  const pending = navigator.locks ? navigator.locks.request(`auth-refresh:${session}`, run) : run()
  const promise = pending.finally(() => {
    if (refreshing?.promise === promise) refreshing = undefined
  })
  refreshing = { session, promise }
  return promise
}

client.interceptors.response.use(
  (response) => {
    checkRequestSession(response.config)
    return response
  },
  async (error: unknown) => {
    if (error === sessionEnded) throw error
    const request: SessionRequest | undefined = axios.isAxiosError(error) ? error.config : undefined
    if (request?.session) {
      checkRequestSession(request)
      const { session } = request
      const tokens = readSessionTokens(session)
      if (tokens && request.authenticated && !request.retried && axios.isAxiosError(error) && error.response?.status === 401) {
        request.retried = true
        if (request.headers.Authorization === `Bearer ${tokens.access}`) await refreshSession(session, tokens)
        return client(request)
      }
    }
    throw normalizeError(error)
  },
)

export default client
