/** WIB (UTC+7) datetime-local text for an instant. */
export function wibLocalTime(instant: string): string {
  return new Date(Date.parse(instant) + 7 * 60 * 60 * 1000).toISOString().slice(0, 23)
}

/** The inverse: datetime-local text read as WIB. */
export function wibInstant(value: string): string {
  return `${value}+07:00`
}

/** WIB text to the minute, as a datetime-local field holds it. */
export function wibFieldValue(instant = new Date().toISOString()): string {
  return wibLocalTime(instant).slice(0, 16)
}

/** Field text read as WIB and turned into an instant; undefined when it is not a date. */
export function wibToIso(value: string): string | undefined {
  const time = Date.parse(wibInstant(value))
  return Number.isNaN(time) ? undefined : new Date(time).toISOString()
}
