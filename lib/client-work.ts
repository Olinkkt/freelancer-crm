import { Deal, DEAL_STAGES } from '@/lib/crm-types'

/** A client's unfinished deals, the one furthest down the pipeline first */
export function currentWork(deals: Deal[], contactId: string): Deal[] {
  return deals
    .filter((d) => d.contactId === contactId && d.stage !== 'Completed')
    .sort((a, b) => DEAL_STAGES.indexOf(b.stage) - DEAL_STAGES.indexOf(a.stage))
}
