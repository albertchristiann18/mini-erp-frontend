/// <reference types="vitest/jsdom" />

import axios, { AxiosError } from 'axios'
import type { AxiosAdapter } from 'axios'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import client from '../../../api/client'
import { activateSession, getActiveSession, readSessionTokens, sessionEnded, signOut } from '../../../lib/authSession'

const credentials = { access: 'fixture-access', refresh: 'fixture-refresh' }
const rotated = { access: 'fixture-rotated-access', refresh: 'fixture-rotated-refresh' }

function fixtureAdapter() {
  return vi.fn<AxiosAdapter>(async (config) => {
    const authorized = config.headers.Authorization === `Bearer ${rotated.access}`
    const response = {
      config, data: 'fixture data', status: authorized ? 200 : 401, statusText: '', headers: {},
    }
    if (!authorized) throw new AxiosError('Expired fixture', undefined, config, undefined, response)
    return response
  })
}

beforeEach(() => vi.stubGlobal('localStorage', jsdom.window.localStorage))
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('shares a refresh across requests and retries them with refreshed credentials', async () => {
  const session = activateSession(getActiveSession(), credentials)
  const refresh = vi.spyOn(axios, 'post').mockResolvedValue({ data: rotated })
  const adapter = fixtureAdapter()

  await Promise.all([client.get('/fixture/', { adapter }), client.get('/fixture/', { adapter })])

  expect(refresh).toHaveBeenCalledTimes(1)
  expect(adapter).toHaveBeenCalledTimes(4)
  expect(readSessionTokens(session)).toEqual(rotated)
})

it('discards a refresh for an ended session and protects the current credentials', async () => {
  const session = activateSession(getActiveSession(), credentials)
  let current = session
  vi.spyOn(axios, 'post').mockImplementation(async () => {
    signOut()
    current = activateSession(getActiveSession(), credentials)
    return { data: rotated }
  })
  const adapter = fixtureAdapter()

  await expect(client.get('/fixture/', { adapter })).rejects.toEqual(sessionEnded)

  expect(adapter).toHaveBeenCalledTimes(1)
  expect(readSessionTokens(session)).toBeNull()
  expect(readSessionTokens(current)).toEqual(credentials)
})
