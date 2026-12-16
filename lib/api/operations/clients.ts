import { z } from 'zod'
import * as repo from '@/lib/db/repository'
import { type Contact } from '@/lib/crm-types'
import { ApiError, notFound } from '../errors'
import { defineOperation } from '../registry'
import { ClientSchema, ColorSchema, DeletedSchema } from '../schemas'
import { queueContactSync } from '@/lib/invoicer/sync'
import { loadClient } from './helpers'

export const createClient = defineOperation({
  name: 'create_client',
  title: 'Create a client',
  description:
    'Add a client (a person, never a company). Fails with conflict when a client with the same email exists; use that client instead. To start work for a new client in one step, call create_deal with contactName.',
  scope: 'write',
  http: { method: 'POST', path: '/clients', status: 201 },
  input: z.object({
    name: z.string().trim().min(1).max(100),
    email: z.string().email().optional(),
    phone: z.string().max(50).optional(),
    notes: z.string().max(5000).optional().describe('Markdown; company or role can go here'),
    color: ColorSchema.optional(),
  }),
  output: ClientSchema,
  example: { name: 'Jana Nováková', email: 'jana@example.com' },
  async handler(input, ctx) {
    const { contacts } = await repo.getWorkspaceData()
    const email = input.email?.trim().toLowerCase()
    const dupe = email && contacts.find((c) => c.email.trim().toLowerCase() === email)
    if (dupe) {
      throw new ApiError('conflict', `Client "${dupe.name}" already has the email ${input.email}`, {
        field: 'email',
        hint: `Use the existing client id "${dupe.id}".`,
      })
    }
    const draft: Omit<Contact, 'id'> = {
      name: input.name,
      email: input.email ?? '',
      phone: input.phone,
      notes: input.notes,
      deals: 0,
      lastTouch: 'Today',
      color: input.color ?? 'blue',
    }
    if (ctx.dryRun) return { ...draft, id: 'dry-run' }
    const created = await repo.createContact(draft)
    ctx.record({ entityType: 'client', entityId: created.id, after: created })
    queueContactSync(created.id)
    return created
  },
})

export const updateClient = defineOperation({
  name: 'update_client',
  title: 'Update a client',
  description: 'Change a client\'s name, email, phone or notes. Name and email changes also update the client\'s deals.',
  scope: 'write',
  idempotent: true,
  http: { method: 'PATCH', path: '/clients/{id}' },
  input: z.object({
    id: z.string().min(1).describe('Client id'),
    name: z.string().trim().min(1).max(100).optional(),
    email: z.string().email().or(z.literal('')).optional(),
    phone: z.string().max(50).nullable().optional(),
    notes: z.string().max(5000).nullable().optional(),
    color: ColorSchema.optional(),
  }),
  output: ClientSchema,
  async handler(input, ctx) {
    const before = await loadClient(input.id)
    const next: Contact = {
      ...before,
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.email !== undefined ? { email: input.email } : {}),
      ...(input.phone !== undefined ? { phone: input.phone ?? undefined } : {}),
      ...(input.notes !== undefined ? { notes: input.notes ?? undefined } : {}),
      ...(input.color !== undefined ? { color: input.color } : {}),
    }
    if (ctx.dryRun) return next
    const saved = await repo.updateContact(next)
    if (!saved) throw notFound('Client', input.id)
    ctx.record({ entityType: 'client', entityId: input.id, before, after: saved })
    queueContactSync(saved.id)
    return saved
  },
})

export const deleteClient = defineOperation({
  name: 'delete_client',
  title: 'Delete a client',
  description: 'Permanently delete a client. Fails while the client still has deals. Only when the user explicitly asks.',
  scope: 'write',
  destructive: true,
  mcp: false,
  http: { method: 'DELETE', path: '/clients/{id}' },
  input: z.object({ id: z.string().min(1) }),
  output: DeletedSchema,
  async handler({ id }, ctx) {
    const before = await loadClient(id)
    const { deals } = await repo.getWorkspaceData()
    if (deals.some((d) => d.contactId === id)) {
      throw new ApiError('conflict', `"${before.name}" still has deals`, { hint: 'Delete or move their deals first.' })
    }
    if (ctx.dryRun) return { id, deleted: false }
    await repo.deleteContact(id)
    ctx.record({ entityType: 'client', entityId: id, before })
    return { id, deleted: true }
  },
})

// -------------------------------------------------------------
// Follow-ups (REST only; deal next actions cover most needs)
// -------------------------------------------------------------
