import { stripDiacritics } from '@/lib/date-utils'

/** Lower case, without accents, so "novak" finds "Novák" */
export const searchKey = (text: string): string => stripDiacritics(text).toLowerCase()

/** True when the typed text appears in any of the fields; an empty search matches everything */
export function matchesSearch(query: string, fields: Array<string | undefined>): boolean {
  const q = searchKey(query.trim())
  return !q || fields.some((field) => field && searchKey(field).includes(q))
}
