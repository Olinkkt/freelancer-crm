'use server'

import { assertAuthenticated } from '@/lib/auth/session'
import * as repo from '@/lib/db/repository'
import {
  Deal,
  Contact,
  FollowUpItem,
  DealStage,
  DeliverableItem,
  WorkspaceData,
} from '@/lib/crm-types'
import { sanitizeErrorMessage } from '@/lib/errors'
import { z } from 'zod'
import {
  ChecklistSchema,
  ContactActionSchema,
  ContactUpdateActionSchema,
  DealActionSchema,
  DealStageSchema,
  DealUpdateActionSchema,
  FollowUpActionSchema,
  IdInput,
} from '@/lib/validations'
import { queueContactSync } from '@/lib/invoicer/sync'

/** Checks an action's input and reports the first problem in plain words */
function parseInput<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const result = schema.safeParse(input)
  if (result.success) return result.data
  const issue = result.error.issues[0]
  const field = issue?.path.join('.')
  throw new Error(field ? `${field}: ${issue.message}` : issue?.message || 'Invalid input')
}

/** Every action: signed-in check, then the work; any failure comes back as one plain message */
async function action<T>(failure: string, work: () => Promise<T>): Promise<T> {
  await assertAuthenticated()
  try {
    return await work()
  } catch (err) {
    throw new Error(sanitizeErrorMessage(err, failure))
  }
}

function found<T>(value: T | null | undefined | false, what: string): T {
  if (!value) throw new Error(`${what} not found`)
  return value
}

export async function fetchWorkspaceData(): Promise<WorkspaceData> {
  return action('Failed to fetch workspace data', () => repo.getWorkspaceData())
}

// Deals

export async function createDealAction(dealData: Omit<Deal, 'id'>): Promise<Deal> {
  return action('Failed to create deal', () =>
    repo.createDeal(parseInput(DealActionSchema, dealData) as Omit<Deal, 'id'>)
  )
}

export async function updateDealAction(deal: Deal): Promise<Deal> {
  return action('Failed to update deal', async () =>
    found(await repo.updateDeal(parseInput(DealUpdateActionSchema, deal) as Deal), 'Deal')
  )
}

export async function deleteDealAction(id: string): Promise<boolean> {
  return action('Failed to delete deal', async () => found(await repo.deleteDeal(parseInput(IdInput, id)), 'Deal'))
}

export async function moveDealStageAction(dealId: string, stage: DealStage): Promise<Deal | null> {
  return action('Failed to update deal stage', () =>
    repo.moveDealStage(parseInput(IdInput, dealId), parseInput(DealStageSchema, stage))
  )
}

export async function updateDealChecklistAction(dealId: string, items: DeliverableItem[]): Promise<Deal | null> {
  return action('Failed to update checklist', () =>
    repo.setDealChecklist(parseInput(IdInput, dealId), parseInput(ChecklistSchema, items))
  )
}

// Clients

export async function createContactAction(contactData: Omit<Contact, 'id'>): Promise<Contact> {
  return action('Failed to create contact', async () => {
    const created = await repo.createContact(parseInput(ContactActionSchema, contactData))
    queueContactSync(created.id)
    return created
  })
}

export async function updateContactAction(contact: Contact): Promise<Contact> {
  return action('Failed to update contact', async () => {
    const updated = found(await repo.updateContact(parseInput(ContactUpdateActionSchema, contact)), 'Contact')
    queueContactSync(updated.id)
    return updated
  })
}

export async function deleteContactAction(id: string): Promise<boolean> {
  return action('Failed to delete contact', async () =>
    found(await repo.deleteContact(parseInput(IdInput, id)), 'Contact')
  )
}

// Follow-ups

export async function toggleFollowUpAction(id: string): Promise<boolean> {
  return action('Failed to toggle follow-up', () => repo.toggleFollowUp(parseInput(IdInput, id)))
}

export async function updateFollowUpAction(followUp: FollowUpItem): Promise<FollowUpItem> {
  return action('Failed to update follow-up', () => repo.updateFollowUp(parseInput(FollowUpActionSchema, followUp)))
}

export async function deleteFollowUpAction(id: string): Promise<boolean> {
  return action('Failed to delete follow-up', async () =>
    found(await repo.deleteFollowUp(parseInput(IdInput, id)), 'Follow-up')
  )
}
