import type { FinanceCutoff } from '../../types/finance'

const jakartaDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta' })

export function jakartaDay(value: string): string {
  return jakartaDate.format(new Date(value))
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
