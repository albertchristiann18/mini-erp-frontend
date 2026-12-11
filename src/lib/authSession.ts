import type { AuthTokens } from '../types/auth'
import type { ApiError } from './errors'

const signOutKey = 'auth-signout'
const endEvent = 'auth-session-ended'
const legacySession = 'legacy'
const newId = () => crypto.getRandomValues(new Uint32Array(4)).join('-')
const signOutGeneration = () => localStorage.getItem(signOutKey) ?? ''
const activeKey = (generation: string) => generation ? `auth-session:${generation}` : 'auth-session'
const signedOutSession = (generation: string) => generation ? `${generation}:` : legacySession
const tokensKey = (session: string) => session === legacySession ? 'tokens' : `tokens:${session}`
const endedKey = (session: string) => `auth-session-ended:${session}`
const activeSession = (generation: string) => localStorage.getItem(activeKey(generation)) ?? signedOutSession(generation)

export const getActiveSession = () => activeSession(signOutGeneration())

let tabSession: string | undefined

export const sessionEnded: ApiError = { status: 401, message: 'Your session ended. Please sign in again.' }

export const getTabSession = () => tabSession ??= getActiveSession()

export const isCurrentSession = (session: string) =>
  session === getTabSession() && session === getActiveSession() && !localStorage.getItem(endedKey(session))

function discardSession(session: string) {
  localStorage.removeItem(tokensKey(session))
  localStorage.removeItem(endedKey(session))
}

export function activateSession(previous: string, tokens: AuthTokens) {
  const generation = signOutGeneration()
  if (previous !== getActiveSession()) throw sessionEnded
  // An activation started before sign-out can publish credentials only in the old generation.
  const next = `${generation}:${newId()}`
  localStorage.setItem(activeKey(generation), next)
  tabSession = next
  discardSession(previous)
  if (!saveSessionTokens(next, tokens)) throw sessionEnded
  return next
}

export function signOut() {
  const previousGeneration = signOutGeneration()
  const previous = activeSession(previousGeneration)
  const generation = newId()
  localStorage.setItem(signOutKey, generation)
  tabSession = signedOutSession(generation)
  discardSession(previous)
  localStorage.removeItem(activeKey(previousGeneration))
}

export function readSessionTokens(session: string, discardMalformed = false): AuthTokens | null {
  if (!isCurrentSession(session)) return null
  const key = tokensKey(session)
  const raw = localStorage.getItem(key)
  if (!raw) return null
  try {
    const tokens: Partial<AuthTokens> | null = JSON.parse(raw)
    if (typeof tokens?.access === 'string' && typeof tokens.refresh === 'string') {
      return isCurrentSession(session) ? { access: tokens.access, refresh: tokens.refresh } : null
    }
  } catch {
    // Ignore malformed storage left by an earlier browser session.
  }
  if (discardMalformed && isCurrentSession(session) && localStorage.getItem(key) === raw) {
    localStorage.removeItem(key)
  }
  return null
}

export function saveSessionTokens(session: string, tokens: AuthTokens) {
  if (!isCurrentSession(session)) return false
  // A late write can only target its own session's key, even across browser processes.
  localStorage.setItem(tokensKey(session), JSON.stringify(tokens))
  if (isCurrentSession(session)) return true
  localStorage.removeItem(tokensKey(session))
  return false
}

export function expireSession(session: string) {
  if (!isCurrentSession(session)) return
  localStorage.setItem(endedKey(session), '1')
  localStorage.removeItem(tokensKey(session))
  window.dispatchEvent(new Event(endEvent))
}

export function onSessionEnd(onEnd: () => void) {
  const checkSession = () => {
    if (!readSessionTokens(getTabSession())) onEnd()
  }
  const onStorage = (event: StorageEvent) => {
    if (event.storageArea !== localStorage) return
    const session = getTabSession()
    if (event.key === null || event.key === activeKey(signOutGeneration()) || event.key === signOutKey || event.key === endedKey(session) ||
      (event.key === tokensKey(session) && event.newValue === null)) {
      checkSession()
    }
  }
  window.addEventListener('storage', onStorage)
  window.addEventListener('pageshow', checkSession)
  window.addEventListener(endEvent, onEnd)
  return () => {
    window.removeEventListener('storage', onStorage)
    window.removeEventListener('pageshow', checkSession)
    window.removeEventListener(endEvent, onEnd)
  }
}
