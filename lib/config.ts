/**
 * Client-accessible configuration with sensible defaults.
 * Configured via NEXT_PUBLIC_* environment variables or fallback values.
 */

/** For a new passcode; a shorter one from an earlier version still opens the CRM */
export const MIN_PASSCODE_LENGTH = 8

/** What is wrong with a new passcode, or null. Blank means none was given. */
export function passcodeProblem(passcode: string): string | null {
  const length = passcode.trim().length
  return length > 0 && length < MIN_PASSCODE_LENGTH ? `Use at least ${MIN_PASSCODE_LENGTH} characters for the passcode.` : null
}

/** Whether numbers and dates can be formatted with it: "en_US" makes the browser throw */
export function isLocale(value: string): boolean {
  try {
    return Intl.getCanonicalLocales(value).length > 0
  } catch {
    return false
  }
}

/** One bad saved or configured locale must not keep the whole app from loading */
export const usableLocale = (value?: string | null): string => (value && isLocale(value) ? value : 'en-US')

export const OPERATOR_CONFIG = {
  name: process.env.NEXT_PUBLIC_OPERATOR_NAME || 'Alex Rivera',
  email: process.env.NEXT_PUBLIC_OPERATOR_EMAIL || 'alex@example.com',
  role: process.env.NEXT_PUBLIC_OPERATOR_ROLE || 'Full-Stack & Product Engineer',
  currency: process.env.NEXT_PUBLIC_DEFAULT_CURRENCY || 'USD',
  currencySymbol: process.env.NEXT_PUBLIC_CURRENCY_SYMBOL || '$',
  locale: usableLocale(process.env.NEXT_PUBLIC_LOCALE),
  appTitle: process.env.NEXT_PUBLIC_APP_TITLE || 'Freelancer CRM',
}

/**
 * Formats a numeric currency amount using the configured currency and locale.
 */
export function formatMoney(
  amount: number,
  settings?: { currency?: string; currencySymbol?: string; locale?: string }
): string {
  const symbol = (settings?.currencySymbol || OPERATOR_CONFIG.currencySymbol || '$').trim()
  const locale = settings?.locale || OPERATOR_CONFIG.locale || 'en-US'
  // Cents only when there are some: 1 500 Kč, but 1 500,50 Kč
  const digits = Number.isInteger(amount) ? 0 : 2
  const formatted = amount
    .toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits })
    .replace(/\s/g, ' ')
  // Check if symbol goes before (e.g., $, €, £, ¥) or after (e.g., Kč, CHF)
  if (['$', '€', '£', '¥'].includes(symbol)) {
    return `${symbol}${formatted}`
  }
  return `${formatted} ${symbol}`
}

const toCents = (amount: number) => (Number.isFinite(amount) ? Math.round(amount * 100) / 100 : 0)

/**
 * Reads an amount someone typed ("25 000 Kč", "$1,500.50", "1.234,56", "25k").
 * Stripping every non-digit would turn 1500.50 into 150050, so the last separator
 * counts as a decimal point unless it is followed by exactly three digits.
 */
export function parseMoneyInput(text: string | number | null | undefined): number {
  if (typeof text === 'number') return toCents(text)
  const input = String(text ?? '')
  // "Kč" also starts with a k, so the k must stand right behind the number and end the word
  const thousands = /\d\s?k(?![\p{L}])/iu.test(input)
  const s = input.replace(/[^0-9.,]/g, '')
  const lastSep = Math.max(s.lastIndexOf(','), s.lastIndexOf('.'))
  const sep = s[lastSep]
  const tail = s.slice(lastSep + 1)
  const mixed = s.includes(sep === ',' ? '.' : ',')
  const isDecimal = lastSep !== -1 && s.split(sep).length === 2 && tail.length > 0 && (tail.length !== 3 || mixed || thousands)

  const whole = (isDecimal ? s.slice(0, lastSep) : s).replace(/[.,]/g, '')
  const amount = Number(isDecimal ? `${whole || '0'}.${tail}` : whole)
  return toCents(thousands ? amount * 1000 : amount)
}

/** Why a typed amount can't be saved, or null. parseMoneyInput alone would read "-500" as 500 and "1e5" as 15. */
export function moneyInputProblem(text: string): string | null {
  // "1 500,-" is a normal Czech way to write a whole amount, so only a minus before the number counts
  if (/[-\u2212\u2013]\s*[^\d\s]*\s*\d/.test(text)) return 'The amount cannot be negative.'
  if (/\d[\s.,]*[^\d\s.,'\u2019]\D*\d/.test(text)) return 'Enter one amount, for example 1500 or 1500.50.'
  return null
}

/**
 * Formats a deal value (string or number) into standard localized currency.
 */
export function formatDealValue(
  value: string | number,
  settings?: { currency?: string; currencySymbol?: string; locale?: string }
): string {
  if (typeof value === 'number') return formatMoney(value, settings)
  return formatMoney(parseMoneyInput(value), settings)
}

/**
 * Returns initials from full operator name (e.g. "Oliver Seidl" -> "OS")
 */
export function getOperatorInitials(name: string = OPERATOR_CONFIG.name): string {
  const parts = name.trim().split(/\s+/)
  if (parts.length === 0) return 'OP'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}
