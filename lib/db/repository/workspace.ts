import { db } from '../client'
import { ensureDbInitialized } from '../init'
import { Deal, Contact, FollowUpItem, WorkspaceData } from '@/lib/crm-types'
import { mapSettingsRow } from './settings'
import { mapContactRow, mapDealRow } from './shared'

// -------------------------------------------------------------
// WORKSPACE AGGREGATE
// -------------------------------------------------------------
export async function getWorkspaceData(): Promise<WorkspaceData> {
  await ensureDbInitialized()

  const [dealRows, contactRows, followUpRows, settingsRow] = await Promise.all([
    db.selectFrom('deals').selectAll().orderBy('created_at', 'desc').execute(),
    db.selectFrom('contacts').selectAll().orderBy('name', 'asc').execute(),
    db.selectFrom('follow_ups').selectAll().orderBy('created_at', 'desc').execute(),
    db.selectFrom('workspace_settings').selectAll().where('id', '=', 'current').executeTakeFirst(),
  ])

  const deals: Deal[] = dealRows.map(mapDealRow)

  // The stored contacts.deals counter is never maintained; count the real deals
  const dealCounts = new Map<string, number>()
  for (const d of deals) {
    if (d.contactId) dealCounts.set(d.contactId, (dealCounts.get(d.contactId) ?? 0) + 1)
  }

  const contacts: Contact[] = contactRows.map((r) => ({ ...mapContactRow(r), deals: dealCounts.get(r.id) ?? 0 }))

  const followUps: FollowUpItem[] = followUpRows.map((r) => ({
    id: r.id,
    day: r.day as FollowUpItem['day'],
    company: r.company,
    action: r.action,
    time: r.time,
    tone: r.tone as FollowUpItem['tone'],
    dealId: r.deal_id ?? undefined,
    completed: Boolean(r.completed),
  }))

  return {
    deals,
    contacts,
    followUps,
    settings: settingsRow ? mapSettingsRow(settingsRow) : undefined,
  }
}
