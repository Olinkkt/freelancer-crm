import { normalizeDueDate } from '@/lib/due-date'
import { db } from '../client'
import { ensureDbInitialized } from '../init'
import { Deal, DealStage, DeliverableItem } from '@/lib/crm-types'
import { formatMoney, OPERATOR_CONFIG } from '@/lib/config'
import { generateId, resolveDealClient, mapDealRow } from './shared'
import { getWorkspaceSettings } from './settings'

// -------------------------------------------------------------
// DEALS REPOSITORY
// -------------------------------------------------------------
export async function createDeal(dealData: Omit<Deal, 'id'>): Promise<Deal> {
  await ensureDbInitialized()

  if (dealData.rawAmount !== undefined && Number(dealData.rawAmount) < 0) {
    throw new Error('Deal value cannot be negative')
  }
  if (dealData.value !== undefined) {
    const valStr = String(dealData.value).trim()
    if (/-\s*\d+/.test(valStr)) {
      throw new Error('Deal value cannot be negative')
    }
    const parsed = parseFloat(valStr.replace(/[^0-9.-]/g, ''))
    if (!isNaN(parsed) && parsed < 0) {
      throw new Error('Deal value cannot be negative')
    }
  }

  const id = generateId('deal')
  const now = new Date().toISOString()
  const rawAmount = Number(dealData.rawAmount) || 0

  const settings = await getWorkspaceSettings()
  const fallback = settings || OPERATOR_CONFIG
  const defaultValue = formatMoney(rawAmount, fallback)

  const nextAction = dealData.next || ''
  const nextDueDate = normalizeDueDate(dealData.nextDueDate)

  // One transaction: a client created for this deal is not left behind if the deal fails to save
  const client = await db.transaction().execute(async (trx) => {
    const client = await resolveDealClient(trx, dealData)
    await trx
      .insertInto('deals')
      .values({
        id,
        title: dealData.title,
        value: dealData.value || defaultValue,
        raw_amount: rawAmount,
        stage: dealData.stage,
        next: nextAction,
        next_due_date: nextDueDate,
        waiting: dealData.waiting ? 1 : 0,
        waiting_since: dealData.waiting ? now : null,
        color: dealData.color || 'blue',
        contact_id: client.id,
        contact_name: client.name,
        contact_email: client.email || null,
        notes: dealData.notes || null,
        start_date: dealData.startDate || null,
        end_date: dealData.endDate || null,
        deliverables: dealData.deliverables ? JSON.stringify(dealData.deliverables) : null,
        invoices: dealData.invoices ? JSON.stringify(dealData.invoices) : null,
        created_at: now,
        updated_at: now,
      })
      .execute()
    return client
  })
  const contactName = client.name
  const contactEmail = client.email || null

  return {
    ...dealData,
    id,
    value: dealData.value || defaultValue,
    contactId: client.id,
    contactName,
    contactEmail: contactEmail || undefined,
    next: nextAction,
    nextDueDate: nextDueDate ?? undefined,
    waiting: !!dealData.waiting,
    waitingSince: dealData.waiting ? now : undefined,
    createdAt: now,
    updatedAt: now,
    deliverables: dealData.deliverables || [],
    invoices: dealData.invoices || [],
  }
}

export async function updateDeal(deal: Deal): Promise<Deal | null> {
  await ensureDbInitialized()

  if (deal.rawAmount !== undefined && Number(deal.rawAmount) < 0) {
    throw new Error('Deal value cannot be negative')
  }
  if (deal.value !== undefined) {
    const valStr = String(deal.value).trim()
    if (/-\s*\d+/.test(valStr)) {
      throw new Error('Deal value cannot be negative')
    }
    const parsed = parseFloat(valStr.replace(/[^0-9.-]/g, ''))
    if (!isNaN(parsed) && parsed < 0) {
      throw new Error('Deal value cannot be negative')
    }
  }

  const oldDeal = await db
    .selectFrom('deals')
    .select(['id', 'contact_id', 'contact_name', 'contact_email', 'waiting', 'waiting_since'])
    .where('id', '=', deal.id)
    .executeTakeFirst()

  if (!oldDeal) {
    return null
  }

  const now = new Date().toISOString()
  const rawAmount = Number(deal.rawAmount) || 0

  const nextAction = deal.next || ''
  const nextDueDate = normalizeDueDate(deal.nextDueDate)
  const clientGiven = !!(deal.contactId || deal.contactName?.trim() || deal.contactEmail?.trim())
  const clientInput = clientGiven
    ? deal
    : { contactId: oldDeal.contact_id, contactName: oldDeal.contact_name, contactEmail: oldDeal.contact_email }

  // Keep the original start while still waiting; reset when waiting begins or ends
  const waitingSince = deal.waiting
    ? Number(oldDeal.waiting) === 1 && oldDeal.waiting_since
      ? oldDeal.waiting_since
      : now
    : null

  const client = await db.transaction().execute(async (trx) => {
    const client = await resolveDealClient(trx, clientInput)
    await trx
      .updateTable('deals')
      .set({
        title: deal.title,
        value: deal.value,
        raw_amount: rawAmount,
        stage: deal.stage,
        next: nextAction,
        next_due_date: nextDueDate,
        waiting: deal.waiting ? 1 : 0,
        waiting_since: waitingSince,
        color: deal.color,
        contact_id: client.id,
        contact_name: client.name,
        contact_email: client.email || null,
        notes: deal.notes || null,
        start_date: deal.startDate || null,
        end_date: deal.endDate || null,
        deliverables: deal.deliverables ? JSON.stringify(deal.deliverables) : null,
        invoices: deal.invoices ? JSON.stringify(deal.invoices) : null,
        updated_at: now,
      })
      .where('id', '=', deal.id)
      .execute()
    return client
  })

  return {
    ...deal,
    contactId: client.id,
    contactName: client.name,
    contactEmail: client.email || undefined,
    next: nextAction,
    nextDueDate: nextDueDate ?? undefined,
    waiting: !!deal.waiting,
    waitingSince: waitingSince ?? undefined,
    updatedAt: now,
  }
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

export async function moveDealStage(dealId: string, stage: DealStage): Promise<Deal | null> {
  await ensureDbInitialized()

  const existing = await db.selectFrom('deals').selectAll().where('id', '=', dealId).executeTakeFirst()

  if (!existing) return null

  // Moving stages only changes the stage. Closed = contract signed; the next
  // action and deliverables carry over into project work untouched.
  const now = new Date().toISOString()
  const dealColor = (existing.color as Deal['color']) || 'blue'

  await db
    .updateTable('deals')
    .set({
      stage,
      color: dealColor,
      updated_at: now,
    })
    .where('id', '=', dealId)
    .execute()

  return mapDealRow({ ...existing, stage, color: dealColor, updated_at: now })
}

/** Replace a deal's checklist (client materials + deliverables) without touching other fields */
export async function setDealChecklist(dealId: string, items: DeliverableItem[]): Promise<Deal | null> {
  await ensureDbInitialized()

  const result = await db
    .updateTable('deals')
    .set({ deliverables: JSON.stringify(items), updated_at: new Date().toISOString() })
    .where('id', '=', dealId)
    .executeTakeFirst()
  if (!Number(result.numUpdatedRows)) return null

  const row = await db.selectFrom('deals').selectAll().where('id', '=', dealId).executeTakeFirst()
  return row ? mapDealRow(row) : null
}
