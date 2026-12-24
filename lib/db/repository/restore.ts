import type { Transaction } from 'kysely'
import { db } from '../client'
import { ensureDbInitialized } from '../init'
import type { Database } from '../schema'
import { snapshotDatabase } from '../sqlite-snapshot'
import { Deal, Contact, FollowUpItem, WorkspaceSettings } from '@/lib/crm-types'
import { resolveDealClient } from './shared'
import { changeSettings, getWorkspaceSettings, insertSettings } from './settings'
import { normalizeDueDate } from '@/lib/due-date'
import { OPERATOR_CONFIG } from '@/lib/config'

// -------------------------------------------------------------
// WORKSPACE RESTORE / IMPORT
// -------------------------------------------------------------
export async function restoreWorkspaceData(snapshot: {
  deals?: Deal[]
  contacts?: Contact[]
  followUps?: FollowUpItem[]
  settings?: Partial<WorkspaceSettings>
}): Promise<{
  dealsCount: number
  contactsCount: number
  followUpsCount: number
  /** Path of the copy of what was replaced; null on PostgreSQL */
  previousCopy: string | null
}> {
  await ensureDbInitialized()

  const totalItems =
    (snapshot.contacts?.length ?? 0) + (snapshot.deals?.length ?? 0) + (snapshot.followUps?.length ?? 0)

  if (totalItems === 0) {
    throw new Error('Cannot restore an empty backup: snapshot contains no data.')
  }

  // The wrong file is easy to pick: what is replaced stays recoverable
  const previousCopy = await snapshotDatabase('before-restore')

  const now = new Date().toISOString()
  const isClaimed = Boolean(await getWorkspaceSettings())

  const result = await db.transaction().execute(async (trx) => {
    // 1. Wipe existing tables cleanly inside transaction
    await trx.deleteFrom('follow_ups').execute()
    await trx.deleteFrom('deals').execute()
    await trx.deleteFrom('contacts').execute()

    // 2. Insert contacts
    if (snapshot.contacts && snapshot.contacts.length > 0) {
      for (const ct of snapshot.contacts) {
        await trx
          .insertInto('contacts')
          .values({
            id: ct.id,
            name: ct.name,
            email: ct.email || '',
            phone: ct.phone ?? null,
            notes: ct.notes ?? null,
            deals: ct.deals || 0,
            last_touch: ct.lastTouch || 'Today',
            color: ct.color || 'blue',
            created_at: now,
            updated_at: now,
          })
          .execute()
      }
    }

    // 3. Insert deals
    if (snapshot.deals && snapshot.deals.length > 0) {
      for (const d of snapshot.deals) {
        const client = await resolveDealClient(trx, d, { takeFirst: true })
        await trx
          .insertInto('deals')
          .values({
            id: d.id,
            title: d.title,
            value: d.value,
            raw_amount: d.rawAmount ?? 0,
            stage: d.stage,
            next: d.next,
            // Old backups may hold free text ("Tomorrow, 10:00")
            next_due_date: normalizeDueDate(d.nextDueDate),
            waiting: d.waiting ? 1 : 0,
            waiting_since: d.waiting ? (d.waitingSince ?? now) : null,
            color: d.color ?? 'blue',
            contact_id: client.id,
            contact_name: client.name,
            contact_email: client.email || null,
            notes: d.notes ?? null,
            start_date: d.startDate ?? null,
            end_date: d.endDate ?? null,
            deliverables: d.deliverables ? JSON.stringify(d.deliverables) : null,
            invoices: d.invoices ? JSON.stringify(d.invoices) : null,
            // Keep the original timestamps: deals are listed newest first by created_at
            created_at: d.createdAt || now,
            updated_at: d.updatedAt || d.createdAt || now,
          })
          .execute()
      }
    }

    // 4. Insert follow_ups
    if (snapshot.followUps && snapshot.followUps.length > 0) {
      for (const f of snapshot.followUps) {
        await trx
          .insertInto('follow_ups')
          .values({
            id: f.id,
            deal_id: f.dealId ?? null,
            day: f.day || 'Today',
            company: f.company,
            action: f.action,
            time: f.time,
            tone: f.tone === 'urgent' ? 'urgent' : 'normal',
            completed: f.completed ? 1 : 0,
            created_at: now,
          })
          .execute()
      }
    }

    // 5. Settings. In the same transaction, so a backup is restored whole or not at all
    if (snapshot.settings) await restoreSettings(trx, snapshot.settings, isClaimed)

    return {
      dealsCount: snapshot.deals?.length || 0,
      contactsCount: snapshot.contacts?.length || 0,
      followUpsCount: snapshot.followUps?.length || 0,
    }
  })

  return { ...result, previousCopy }
}

/** Restoring onto a new install also claims it, but only under a name the backup really has */
async function restoreSettings(
  trx: Transaction<Database>,
  { timeZone: _browserSetsIt, ...settings }: Partial<WorkspaceSettings>,
  isClaimed: boolean
): Promise<void> {
  if (isClaimed) {
    await changeSettings(trx, settings)
    return
  }
  const { operatorName, operatorEmail } = settings
  if (!operatorName || !operatorEmail) return
  await insertSettings(trx, {
    operatorName,
    operatorEmail,
    operatorRole: settings.operatorRole,
    currency: settings.currency || OPERATOR_CONFIG.currency,
    currencySymbol: settings.currencySymbol || OPERATOR_CONFIG.currencySymbol,
    locale: settings.locale || OPERATOR_CONFIG.locale,
  })
}
