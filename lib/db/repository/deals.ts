import { normalizeDueDate } from '@/lib/due-date'
import { db, isPostgres } from '../client'
import { ensureDbInitialized } from '../init'
import { Deal, DealStage, withStage } from '@/lib/crm-types'
import { formatMoney, OPERATOR_CONFIG } from '@/lib/config'
import { queueContactSync } from '@/lib/invoicer/sync'
import { mergeNotes } from '@/lib/merge-notes'
import { generateId } from '@/lib/id'
import { resolveDealClient, mapDealRow, normalize } from './shared'
import { getWorkspaceSettings } from './settings'

// -------------------------------------------------------------
// DEALS REPOSITORY
// -------------------------------------------------------------
function assertNotNegative({ rawAmount, value }: { rawAmount?: number; value?: string }): void {
  if (Number(rawAmount) < 0 || /-\s*\d/.test(value ?? '')) throw new Error('Deal value cannot be negative')
}

export async function createDeal(dealData: Omit<Deal, 'id'>): Promise<Deal> {
  await ensureDbInitialized()
  assertNotNegative(dealData)

  const now = new Date().toISOString()
  const rawAmount = Number(dealData.rawAmount) || 0
  const settings = (await getWorkspaceSettings()) || OPERATOR_CONFIG

  // One transaction: a client created for this deal is not left behind if the deal fails to save
  const { row, client } = await db.transaction().execute(async (trx) => {
    const client = await resolveDealClient(trx, dealData)
    const deal = {
      ...dealData,
      id: generateId('deal'),
      rawAmount,
      value: dealData.value || formatMoney(rawAmount, settings),
      waitingSince: dealData.waiting ? now : undefined,
    }
    const row = await trx
      .insertInto('deals')
      .values({ ...dealColumns(deal, client), id: deal.id, created_at: now, updated_at: now })
      .returningAll()
      .executeTakeFirstOrThrow()
    return { row, client }
  })
  if (client.isNew) queueContactSync(client.id)
  return mapDealRow(row)
}

/** Everything a deal stores except its id and timestamps */
function dealColumns(deal: Omit<Deal, 'id'>, client: { id: string; name: string; email: string }) {
  return {
    title: deal.title,
    value: deal.value,
    raw_amount: Number(deal.rawAmount) || 0,
    stage: deal.stage,
    next: deal.next || '',
    next_due_date: normalizeDueDate(deal.nextDueDate),
    waiting: deal.waiting ? 1 : 0,
    waiting_since: deal.waitingSince || null,
    color: deal.color || 'blue',
    contact_id: client.id,
    contact_name: client.name,
    contact_email: client.email || null,
    notes: deal.notes || null,
    start_date: deal.startDate || null,
    end_date: deal.endDate || null,
    deliverables: deal.deliverables ? JSON.stringify(deal.deliverables) : null,
    invoices: deal.invoices ? JSON.stringify(deal.invoices) : null,
  }
}

/**
 * Every change to a deal goes through here: read, change and write in one transaction,
 * so two changes at the same time can't undo each other. `change` gets its own copy.
 * Null when the deal is gone.
 */
export async function changeDeal(
  id: string,
  change: (deal: Deal) => Deal | Promise<Deal>
): Promise<{ before: Deal; after: Deal } | null> {
  await ensureDbInitialized()

  const result = await db.transaction().execute(async (trx) => {
    const query = trx.selectFrom('deals').selectAll().where('id', '=', id)
    const row = await (isPostgres ? query.forUpdate() : query).executeTakeFirst()
    if (!row) return null

    const before = mapDealRow(row)
    const next = await change(mapDealRow(row))
    assertNotNegative(next)

    const now = new Date().toISOString()
    // The clock starts when waiting starts, not on every save
    next.waitingSince = next.waiting ? (before.waiting && before.waitingSince) || now : undefined

    const clientGiven = !!(next.contactId || next.contactName?.trim() || next.contactEmail?.trim())
    const client = await resolveDealClient(trx, clientGiven ? next : before, {
      // An old deal without a client id must stay editable
      takeFirst: !clientGiven || normalize(next.contactName) === normalize(before.contactName),
    })
    const saved = await trx
      .updateTable('deals')
      .set({ ...dealColumns(next, client), updated_at: now })
      .where('id', '=', id)
      .returningAll()
      .executeTakeFirstOrThrow()
    return { before, after: mapDealRow(saved), client }
  })
  if (!result) return null

  if (result.client.isNew) queueContactSync(result.client.id)
  return { before: result.before, after: result.after }
}

/** Changes only the fields given; a field given as undefined is cleared */
export async function updateDeal({ id, ...fields }: Partial<Deal> & { id: string }): Promise<Deal | null> {
  const changed = await changeDeal(id, (deal) => ({ ...withStage(deal, fields.stage ?? deal.stage), ...fields }))
  return changed && changed.after
}

export const moveDealStage = (id: string, stage: DealStage) => updateDeal({ id, stage })

/** Saves notes that were edited starting from `base`, keeping what someone else added since */
export async function saveDealNotes(id: string, notes: string, base: string): Promise<Deal | null> {
  const changed = await changeDeal(id, (deal) => ({ ...deal, notes: mergeNotes(base, notes, deal.notes ?? '') }))
  return changed && changed.after
}

export async function getDealById(idOrSlug: string): Promise<Deal | null> {
  await ensureDbInitialized()

  const row = await db.selectFrom('deals').selectAll().where('id', '=', idOrSlug).executeTakeFirst()

  if (row) {
    return mapDealRow(row)
  }

  // Fallback: match by title or client name, or slugified match
  const allDeals = await db.selectFrom('deals').selectAll().execute()
  const normalizedSlug = idOrSlug
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
  const match = allDeals.find((d) => {
    if (d.title.toLowerCase() === idOrSlug.toLowerCase()) return true
    const clientName = (d.contact_name || '').toLowerCase()
    if (clientName && clientName === idOrSlug.toLowerCase()) return true
    const titleSlug = d.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
    const clientSlug = clientName.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
    return titleSlug === normalizedSlug || (!!clientSlug && clientSlug === normalizedSlug)
  })

  if (!match) return null
  return mapDealRow(match)
}

export async function deleteDeal(id: string): Promise<boolean> {
  await ensureDbInitialized()

  const existing = await db.selectFrom('deals').select('id').where('id', '=', id).executeTakeFirst()

  if (!existing) return false

  // Delete the deal and unlink its follow-ups together
  await db.transaction().execute(async (trx) => {
    await trx.deleteFrom('deals').where('id', '=', id).execute()
    await trx.updateTable('follow_ups').set({ deal_id: null }).where('deal_id', '=', id).execute()
  })

  return true
}
