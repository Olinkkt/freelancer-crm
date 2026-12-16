import { db } from '../client'
import { ensureDbInitialized } from '../init'
import { Contact } from '@/lib/crm-types'
import { generateId } from './shared'

// -------------------------------------------------------------
// CONTACTS REPOSITORY
// -------------------------------------------------------------
export async function createContact(contactData: Omit<Contact, 'id'>): Promise<Contact> {
  await ensureDbInitialized()

  const id = generateId('cont')
  const now = new Date().toISOString()

  await db
    .insertInto('contacts')
    .values({
      id,
      name: contactData.name,
      email: contactData.email || '',
      phone: contactData.phone || null,
      notes: contactData.notes || null,
      deals: contactData.deals || 0,
      last_touch: contactData.lastTouch || 'Recently',
      color: contactData.color || 'blue',
      created_at: now,
      updated_at: now,
    })
    .execute()

  return {
    ...contactData,
    id,
  }
}

export async function updateContact(contact: Contact): Promise<Contact | null> {
  await ensureDbInitialized()

  const existing = await db.selectFrom('contacts').select('id').where('id', '=', contact.id).executeTakeFirst()

  if (!existing) {
    return null
  }

  const now = new Date().toISOString()

  await db.transaction().execute(async (trx) => {
    await trx
      .updateTable('contacts')
      .set({
        name: contact.name,
        email: contact.email,
        phone: contact.phone || null,
        notes: contact.notes || null,
        deals: contact.deals,
        last_touch: contact.lastTouch,
        color: contact.color,
        updated_at: now,
      })
      .where('id', '=', contact.id)
      .execute()

    // Keep denormalized client name/email on the client's deals in sync
    await trx
      .updateTable('deals')
      .set({ contact_name: contact.name, contact_email: contact.email || null, updated_at: now })
      .where('contact_id', '=', contact.id)
      .execute()
  })

  return contact
}

export async function deleteContact(id: string): Promise<boolean> {
  await ensureDbInitialized()

  const linkedDeal = await db.selectFrom('deals').select('id').where('contact_id', '=', id).executeTakeFirst()
  if (linkedDeal) {
    throw new Error('This client still has deals. Delete or reassign them first.')
  }

  const result = await db.deleteFrom('contacts').where('id', '=', id).execute()

  return Number(result[0]?.numDeletedRows ?? 0) > 0
}
