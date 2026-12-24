import { Kysely, type Selectable } from 'kysely'
import { Database } from '../schema'
import { Contact, Deal, DealStage, DeliverableItem, InvoiceMilestone } from '@/lib/crm-types'
import { generateId } from '@/lib/id'

function safeParseJson<T>(jsonStr: string | null | undefined, fallback: T): T {
  if (!jsonStr) return fallback
  try {
    return JSON.parse(jsonStr) as T
  } catch {
    return fallback
  }
}

/** A JSON list column. Damaged entries are left out: one of them must not keep the whole app from loading. */
export function parseList<T extends object>(json: string | null | undefined): T[] {
  const list = safeParseJson<unknown>(json, [])
  return Array.isArray(list) ? list.filter((entry): entry is T => typeof entry === 'object' && entry !== null) : []
}

export const normalize = (v: string | null | undefined) => (v ? v.trim().toLowerCase() : '')

/**
 * The client someone means by a name and maybe an email. The email decides. Two people may
 * share a name, so a name never beats a different email: with an email given, it finds only
 * a client that has none. Several matches mean the name alone can't tell.
 */
export function findClients<T extends { name: string; email?: string | null }>(clients: T[], name?: string | null, email?: string | null): T[] {
  const byEmail = normalize(email) ? clients.find((c) => normalize(c.email) === normalize(email)) : undefined
  if (byEmail) return [byEmail]
  if (!normalize(name)) return []
  return clients.filter((c) => normalize(c.name) === normalize(name) && !(normalize(email) && normalize(c.email)))
}

/**
 * Every deal belongs to a client (person). Resolves the client by id, else with findClients;
 * creates the client when none matches. A name that several clients share is refused, unless
 * `takeFirst`: for old data without an id, where there is nobody to ask.
 */
export async function resolveDealClient(
  executor: Kysely<Database>,
  input: { contactId?: string | null; contactName?: string | null; contactEmail?: string | null },
  { takeFirst = false } = {},
): Promise<{ id: string; name: string; email: string; isNew?: boolean }> {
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
  const matches = findClients(all, name, email)
  if (matches.length === 1 || (matches.length > 1 && takeFirst)) return matches[0]
  // With a new email it is one more person of that name
  if (matches.length > 1 && !email) throw new Error(`Several clients are named "${name}". Pick one of them.`)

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
  return { ...created, isNew: true }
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
    deliverables: parseList<DeliverableItem>(r.deliverables),
    invoices: parseList<InvoiceMilestone>(r.invoices),
    createdAt: r.created_at,
    updatedAt: r.updated_at ?? undefined,
  }
}

/** `deals` is the stored counter, which nothing maintains; count the client's deals instead */
export function mapContactRow(r: Selectable<Database['contacts']>): Contact {
  return {
    id: r.id,
    name: r.name,
    email: r.email,
    phone: r.phone ?? undefined,
    notes: r.notes ?? undefined,
    deals: r.deals,
    lastTouch: r.last_touch,
    color: r.color as Contact['color'],
  }
}
