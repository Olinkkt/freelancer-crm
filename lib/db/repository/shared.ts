import { Kysely, type Selectable } from 'kysely'
import { Database } from '../schema'
import { Deal, DealStage, DeliverableItem, InvoiceMilestone } from '@/lib/crm-types'

export function safeParseJson<T>(jsonStr: string | null | undefined, fallback: T): T {
  if (!jsonStr) return fallback
  try {
    return JSON.parse(jsonStr) as T
  } catch {
    return fallback
  }
}

export function generateId(prefix: string): string {
  const rand = Math.random().toString(36).substring(2, 8)
  return `${prefix}-${Date.now()}-${rand}`
}

export const normalize = (v: string | null | undefined) => (v ? v.trim().toLowerCase() : '')

/**
 * Every deal belongs to a client (person). Resolves the client by id, then by
 * email, then by name; creates the client when none matches.
 */
export async function resolveDealClient(
  executor: Kysely<Database>,
  input: { contactId?: string | null; contactName?: string | null; contactEmail?: string | null },
): Promise<{ id: string; name: string; email: string }> {
  if (input.contactId) {
    const byId = await executor
      .selectFrom('contacts')
      .select(['id', 'name', 'email'])
      .where('id', '=', input.contactId)
      .executeTakeFirst()
    if (byId) return byId
  }

  const name = input.contactName?.trim() || ''
  const email = input.contactEmail?.trim() || ''
  if (!name && !email) {
    throw new Error('Client is required')
  }

  const all = await executor.selectFrom('contacts').select(['id', 'name', 'email']).execute()
  const match =
    (email && all.find((c) => normalize(c.email) === normalize(email))) ||
    (name && all.find((c) => normalize(c.name) === normalize(name)))
  if (match) return match

  const now = new Date().toISOString()
  const created = { id: generateId('cont'), name: name || email, email }
  await executor
    .insertInto('contacts')
    .values({
      id: created.id,
      name: created.name,
      email: created.email,
      phone: null,
      notes: null,
      deals: 0,
      last_touch: 'Today',
      color: 'blue',
      created_at: now,
      updated_at: now,
    })
    .execute()
  return created
}

export function mapDealRow(r: Selectable<Database['deals']>): Deal {
  const stage = (r.stage as DealStage) || 'Lead'

  return {
    id: r.id,
    title: r.title,
    value: r.value,
    rawAmount: Number(r.raw_amount) || 0,
    stage,
    next: r.next,
    nextDueDate: r.next_due_date ?? undefined,
    waiting: Number(r.waiting) === 1,
    waitingSince: r.waiting_since ?? undefined,
    color: (r.color as Deal['color']) || 'blue',
    contactId: r.contact_id ?? undefined,
    contactName: r.contact_name ?? '',
    contactEmail: r.contact_email ?? undefined,
    notes: r.notes ?? undefined,
    startDate: r.start_date ?? undefined,
    endDate: r.end_date ?? undefined,
    deliverables: safeParseJson<DeliverableItem[]>(r.deliverables, []),
    invoices: safeParseJson<InvoiceMilestone[]>(r.invoices, []),
    createdAt: r.created_at,
    updatedAt: r.updated_at ?? undefined,
  }
}
