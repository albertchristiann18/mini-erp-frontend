import type { FinanceCutoff, FinanceScope } from '../../types/finance'
import type { MarketplaceConnection } from '../../types/marketplace'

const jakartaDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta' })

const wibDateTime = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta',
})

export function reportParams(search: URLSearchParams, scope: FinanceScope, period: string): URLSearchParams {
  const params = new URLSearchParams()
  for (const key of ['scope', 'period', 'from', 'to']) {
    const value = key === 'scope' ? scope : key === 'period' ? period : search.get(key)
    if (value) params.set(key, value)
  }
  return params
}

export function channelName(id: string, channels?: MarketplaceConnection[]): string {
  return channels?.find(channel => channel.id === id)?.display_name
    ?? ({ SHOPEE: 'Shopee', TIKTOK: 'TikTok', MANUAL: 'Manual' } as Record<string, string>)[id.toUpperCase()]
    ?? id
}

export function jakartaDay(value: string): string {
  return jakartaDate.format(new Date(value))
}

export function jakartaDateTime(value: string): string {
  return wibDateTime.format(new Date(value))
}

export function shiftPeriod(period: string, offset: number): string {
  const date = new Date(`${period}-01T00:00:00Z`)
  date.setUTCMonth(date.getUTCMonth() + offset)
  return date.toISOString().slice(0, 7)
}

export function currentPeriod(cutoff: FinanceCutoff): string {
  const jakartaNow = new Date(Date.now() + 7 * 60 * 60 * 1000)
  const [date, time] = jakartaNow.toISOString().split('T')
  const pastCutoff = jakartaNow.getUTCDate() > cutoff.cutoff_day
    || (jakartaNow.getUTCDate() === cutoff.cutoff_day && time > `${cutoff.cutoff_time.slice(0, 8)}.000Z`)
  return pastCutoff ? shiftPeriod(date.slice(0, 7), 1) : date.slice(0, 7)
}
