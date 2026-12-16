import { parseMoneyInput } from '@/lib/config'
import type { Deal } from '@/lib/crm-types'

/** Sum of deal amounts, falling back to the formatted value for old rows */
export function pipelineAmount(deals: Deal[]): number {
  return deals.reduce((sum, d) => sum + (d.rawAmount || parseMoneyInput(d.value)), 0)
}
