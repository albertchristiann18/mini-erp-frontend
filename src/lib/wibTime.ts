/** WIB (UTC+7) datetime-local text for an instant. */
export function wibLocalTime(instant: string): string {
  return new Date(Date.parse(instant) + 7 * 60 * 60 * 1000).toISOString().slice(0, 23)
}

/** The inverse: datetime-local text read as WIB. */
export function wibInstant(value: string): string {
  return `${value}+07:00`
}
