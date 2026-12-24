/**
 * Returns date in YYYY-MM-DD format based on local time
 */
export function getDateString(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value })
    return true
  } catch {
    return false
  }
}

/** The browser's time zone, e.g. "Europe/Prague" */
export function browserTimeZone(): string | undefined {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined
}

/**
 * Today's date in a time zone, as noon of that date in local time, which is what the date
 * helpers count from. Without a zone it follows the server's clock (`TZ`).
 */
export function todayIn(timeZone?: string, at: Date = new Date()): Date {
  if (!timeZone || !isTimeZone(timeZone)) return at
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(at)
  const [year, month, day] = ['year', 'month', 'day'].map((type) => Number(parts.find((p) => p.type === type)?.value))
  return new Date(year, month - 1, day, 12)
}

/**
 * Formats a date into "DayOfWeek, Month Day, Year" (e.g. "Friday, September 25, 2026")
 */
export function getFormattedToday(date: Date = new Date()): string {
  return date.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  })
}

/**
 * Returns dynamic greeting based on the current hour:
 * - < 12: Good morning
 * - 12 - 17: Good afternoon
 * - >= 18: Good evening
 */
export function getDynamicGreeting(name: string, date: Date = new Date()): string {
  const hour = date.getHours()
  if (hour < 12) {
    return `Good morning, ${name}.`
  }
  if (hour < 18) {
    return `Good afternoon, ${name}.`
  }
  return `Good evening, ${name}.`
}

/**
 * Strips diacritics / accents from text (e.g. "pondělí" -> "pondeli")
 */
export function stripDiacritics(str: string): string {
  return str.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
}
