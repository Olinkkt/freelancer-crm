'use server'

import { runAction } from '@/lib/run-action'
import * as repo from '@/lib/db/repository'
import {
  Deal,
  Contact,
  FollowUpItem,
  DealStage,
} from '@/lib/crm-types'
import {
  ContactActionSchema,
  ContactUpdateActionSchema,
  DealActionSchema,
  DealStageSchema,
  DealUpdateActionSchema,
  FollowUpActionSchema,
  IdInput,
  InvoiceChangeSchema,
  NotesInput,
  TaskChangeSchema,
  parseInput,
  parsePatch,
} from '@/lib/validations'
import { OPERATOR_CONFIG } from '@/lib/config'
import { applyInvoiceChange, type InvoiceChange } from '@/lib/invoices'
import { queueContactSync } from '@/lib/invoicer/sync'
import { applyTaskChange, MAX_TASKS, type TaskChange } from '@/lib/tasks'

function found<T>(value: T | null, what: string): T {
  if (value === null) throw new Error(`${what} not found`)
  return value
}

export async function fetchWorkspaceData() {
  return runAction('Failed to fetch workspace data', () => repo.getWorkspaceData())
}

// Deals

export async function createDealAction(dealData: Omit<Deal, 'id'>) {
  return runAction('Failed to create deal', () =>
    repo.createDeal(parseInput(DealActionSchema, dealData) as Omit<Deal, 'id'>)
  )
}

/**
 * Changes only the fields it is given, so a form can't undo what an agent changed on the
 * deal while it was open. `notesBase` is the text the notes were edited from.
 */
export async function updateDealAction(changes: Partial<Deal> & { id: string }, notesBase?: string) {
  return runAction('Failed to update deal', async () => {
    const { notes, ...fields } = parsePatch(DealUpdateActionSchema, changes) as Partial<Deal> & { id: string }
    let deal = found(await repo.updateDeal(fields), 'Deal')
    if ('notes' in changes) {
      deal = found(await repo.saveDealNotes(deal.id, notes ?? '', parseInput(NotesInput, notesBase ?? deal.notes ?? '')), 'Deal')
    }
    return deal
  })
}

export async function deleteDealAction(id: string) {
  return runAction('Failed to delete deal', async () => found((await repo.deleteDeal(parseInput(IdInput, id))) || null, 'Deal'))
}

export async function moveDealStageAction(dealId: string, stage: DealStage) {
  return runAction('Failed to update deal stage', async () =>
    found(await repo.moveDealStage(parseInput(IdInput, dealId), parseInput(DealStageSchema, stage)), 'Deal')
  )
}

/** Adds, edits, moves or deletes one task or client material */
export async function changeTaskAction(dealId: string, change: TaskChange) {
  return runAction('Failed to save the task', async () => {
    const parsed = parseInput(TaskChangeSchema, change)
    const saved = await repo.changeDeal(parseInput(IdInput, dealId), (deal) => {
      const tasks = deal.deliverables ?? []
      if (parsed.type === 'add' && tasks.length >= MAX_TASKS) throw new Error(`A deal can hold at most ${MAX_TASKS} tasks`)
      if ((parsed.type === 'edit' || parsed.type === 'move') && !tasks.some((t) => t.id === parsed.id)) {
        throw new Error('Task not found')
      }
      return { ...deal, deliverables: applyTaskChange(tasks, parsed) }
    })
    return found(saved, 'Deal').after
  })
}

/** Adds, edits or deletes one invoice */
export async function changeInvoiceAction(dealId: string, change: InvoiceChange) {
  return runAction('Failed to save the invoice', async () => {
    const parsed = parseInput(InvoiceChangeSchema, change)
    const settings = (await repo.getWorkspaceSettings()) ?? OPERATOR_CONFIG
    const saved = await repo.changeDeal(parseInput(IdInput, dealId), (deal) => {
      const invoices = deal.invoices ?? []
      if (parsed.type === 'edit' && !invoices.some((i) => i.id === parsed.id)) throw new Error('Invoice not found')
      return { ...deal, invoices: applyInvoiceChange(invoices, parsed, deal, settings) }
    })
    return found(saved, 'Deal').after
  })
}

/** Notes autosave. `base` is the text the edit started from: what an agent added since is kept. */
export async function updateDealNotesAction(dealId: string, notes: string, base: string) {
  return runAction('Failed to save notes', async () =>
    found(
      await repo.saveDealNotes(parseInput(IdInput, dealId), parseInput(NotesInput, notes), parseInput(NotesInput, base)),
      'Deal'
    )
  )
}

// Clients

export async function createContactAction(contactData: Omit<Contact, 'id'>) {
  return runAction('Failed to create client', async () => {
    const created = await repo.createContact(parseInput(ContactActionSchema, contactData))
    queueContactSync(created.id)
    return created
  })
}

/** Changes only the fields it is given */
export async function updateContactAction(contact: Partial<Contact> & { id: string }) {
  return runAction('Failed to update client', async () => {
    const updated = found(await repo.updateContact(parsePatch(ContactUpdateActionSchema, contact)), 'Client')
    queueContactSync(updated.id)
    return updated
  })
}

export async function deleteContactAction(id: string) {
  return runAction('Failed to delete client', async () =>
    found((await repo.deleteContact(parseInput(IdInput, id))) || null, 'Client')
  )
}

// Follow-ups

export async function toggleFollowUpAction(id: string) {
  return runAction('Failed to toggle follow-up', async () =>
    found(await repo.toggleFollowUp(parseInput(IdInput, id)), 'Follow-up')
  )
}

export async function updateFollowUpAction(followUp: FollowUpItem) {
  return runAction('Failed to update follow-up', async () =>
    found(await repo.updateFollowUp(parseInput(FollowUpActionSchema, followUp)), 'Follow-up')
  )
}

export async function deleteFollowUpAction(id: string) {
  return runAction('Failed to delete follow-up', async () =>
    found((await repo.deleteFollowUp(parseInput(IdInput, id))) || null, 'Follow-up')
  )
}
