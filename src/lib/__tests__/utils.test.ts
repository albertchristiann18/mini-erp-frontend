import { afterEach, expect, it, vi } from 'vitest'
import { formatDate } from '../utils'

afterEach(() => { vi.unstubAllEnvs() })

// each instant falls on a different day in that zone than in Jakarta
it.each([
  ['America/Los_Angeles', '2026-12-24T18:00:00Z'],
  ['Pacific/Kiritimati', '2026-12-25T12:00:00Z'],
])('shows the Jakarta day on a computer set to %s', (zone, instant) => {
  vi.stubEnv('TZ', zone)
  expect(new Date(instant).getDate()).not.toBe(25)

  expect(formatDate(instant)).toBe('25 Des 2026')
  expect(formatDate('2026-12-25')).toBe('25 Des 2026')
})
