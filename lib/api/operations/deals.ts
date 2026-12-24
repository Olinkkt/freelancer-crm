import { z } from 'zod'
import * as repo from '@/lib/db/repository'
import { findClients } from '@/lib/db/repository/shared'
import { nextDealStage, withStage, type Deal } from '@/lib/crm-types'
import { formatMoney } from '@/lib/config'
import { getDateString } from '@/lib/date-utils'
import { ApiError } from '../errors'
import { defineOperation } from '../registry'
import { ColorSchema, DealSchema, DeletedSchema, DueDateInput, StageSchema } from '../schemas'
import { moneySettings, parseDue, assertNextActionRule, loadDeal, loadClient, mutateDeal, DealId } from './helpers'

const DealFields = {
  title: z.string().trim().min(1).max(100),
  stage: StageSchema,
  rawAmount: z.number().min(0).describe('Deal amount in the workspace currency (number). value is formatted from it.'),
  next: z.string().trim().max(200).describe('Next action: the concrete thing you do next, e.g. "Send proposal"'),
  nextDueDate: DueDateInput,
  waiting: z.boolean().describe('true = waiting on the client; no next action needed'),
  notes: z.string().max(50000).describe('Markdown notes (replaces existing notes; use add_note to append)'),
  startDate: DueDateInput.describe('Project start date'),
  endDate: DueDateInput.describe('Project deadline'),
  color: ColorSchema,
}

/** A name several clients share can't say whose deal it is */
async function assertOneClient(name?: string, email?: string) {
  if (email) return
  const matches = findClients((await repo.getWorkspaceData()).contacts, name)
  if (matches.length < 2) return
  throw new ApiError('conflict', `${matches.length} clients are named "${name}"`, {
    field: 'contactName',
    hint: `Ask the user which one, then pass contactId: ${matches.map((c) => `${c.id} (${c.email || c.phone || 'no email'})`).join(', ')}.`,
  })
}

export const createDeal = defineOperation({
  name: 'create_deal',
  title: 'Create a deal',
  description:
    'Create a deal for a client. Pass contactId for an existing client, or contactName (and contactEmail) to match or create one: the email decides, and a name never matches a client with a different email. Every deal needs next + nextDueDate unless waiting is true. Search first so you don\'t duplicate an existing deal.',
  scope: 'write',
  http: { method: 'POST', path: '/deals', status: 201 },
  input: z
    .object({
      title: DealFields.title,
      stage: DealFields.stage.optional().default('Lead'),
      contactId: z.string().optional().describe('Existing client id'),
      contactName: z.string().trim().max(100).optional().describe('Client name; matched or created when no contactId'),
      contactEmail: z.string().email().optional(),
      rawAmount: DealFields.rawAmount.optional(),
      next: DealFields.next.optional(),
      nextDueDate: DealFields.nextDueDate.optional(),
      waiting: DealFields.waiting.optional(),
      notes: DealFields.notes.optional(),
      startDate: DealFields.startDate.optional(),
      endDate: DealFields.endDate.optional(),
      color: DealFields.color.optional(),
    })
    .refine((d) => !!(d.contactId || d.contactName || d.contactEmail), {
      message: 'A client is required: pass contactId, or contactName',
      path: ['contactName'],
    }),
  output: DealSchema,
  example: {
    title: 'Portfolio website',
    contactName: 'Jana Nováková',
    contactEmail: 'jana@example.com',
    rawAmount: 45000,
    next: 'Send proposal',
    nextDueDate: 'friday',
  },
  async handler(input, ctx) {
    if (input.contactId) await loadClient(input.contactId)
    else await assertOneClient(input.contactName, input.contactEmail)
    const settings = await moneySettings()
    const rawAmount = input.rawAmount ?? 0
    const draft: Omit<Deal, 'id'> = {
      title: input.title,
      stage: input.stage,
      value: formatMoney(rawAmount, settings),
      rawAmount,
      next: input.next ?? '',
      nextDueDate: parseDue(input.nextDueDate, ctx.today),
      waiting: input.waiting,
      color: input.color ?? 'blue',
      contactId: input.contactId,
      contactName: input.contactName ?? '',
      contactEmail: input.contactEmail,
      notes: input.notes,
      startDate: parseDue(input.startDate, ctx.today, 'startDate'),
      endDate: parseDue(input.endDate, ctx.today, 'endDate'),
      deliverables: [],
      invoices: [],
    }
    assertNextActionRule({ ...draft, id: 'new' })
    if (ctx.dryRun) return { ...draft, id: 'dry-run' }
    const created = await repo.createDeal(draft)
    const after = (await repo.getDealById(created.id)) ?? created
    ctx.record({ entityType: 'deal', entityId: created.id, after })
    return after
  },
})

export const updateDeal = defineOperation({
  name: 'update_deal',
  title: 'Update a deal',
  description:
    'Change fields on a deal. Only the fields you pass change. For the common changes prefer the focused tools: advance_deal_stage, set_next_action, set_waiting, add_note, add_task.',
  scope: 'write',
  http: { method: 'PATCH', path: '/deals/{id}' },
  input: z.object({
    id: DealId,
    title: DealFields.title.optional(),
    stage: DealFields.stage.optional(),
    rawAmount: DealFields.rawAmount.optional(),
    next: DealFields.next.optional(),
    nextDueDate: DealFields.nextDueDate.nullable().optional(),
    waiting: DealFields.waiting.optional(),
    notes: DealFields.notes.nullable().optional(),
    startDate: DealFields.startDate.nullable().optional(),
    endDate: DealFields.endDate.nullable().optional(),
    color: DealFields.color.optional(),
    contactId: z.string().optional().describe('Move the deal to another existing client'),
  }),
  output: DealSchema,
  example: { id: 'deal-123', rawAmount: 52000, endDate: '2026-12-15' },
  async handler(input, ctx) {
    const settings = await moneySettings()
    if (input.contactId) await loadClient(input.contactId)
    const touchesNext = input.next !== undefined || input.nextDueDate !== undefined || input.waiting !== undefined
    return mutateDeal(
      ctx,
      input.id,
      (d) => {
        if (input.title !== undefined) d.title = input.title
        if (input.stage !== undefined) d = withStage(d, input.stage)
        if (input.rawAmount !== undefined) {
          d.rawAmount = input.rawAmount
          d.value = formatMoney(input.rawAmount, settings)
        }
        if (input.next !== undefined) d.next = input.next
        if (input.nextDueDate !== undefined) d.nextDueDate = parseDue(input.nextDueDate, ctx.today)
        if (input.waiting !== undefined) d.waiting = input.waiting
        if (input.notes !== undefined) d.notes = input.notes ?? undefined
        if (input.startDate !== undefined) d.startDate = parseDue(input.startDate, ctx.today, 'startDate')
        if (input.endDate !== undefined) d.endDate = parseDue(input.endDate, ctx.today, 'endDate')
        if (input.color !== undefined) d.color = input.color
        if (input.contactId) {
          d.contactId = input.contactId
          d.contactName = ''
          d.contactEmail = undefined
        }
        return d
      },
      { checkNextAction: touchesNext }
    )
  },
})

export const deleteDeal = defineOperation({
  name: 'delete_deal',
  title: 'Delete a deal',
  description: 'Permanently delete a deal with its tasks, notes and invoices. Cannot be undone. Only when the user explicitly asks.',
  scope: 'write',
  destructive: true,
  mcp: false,
  http: { method: 'DELETE', path: '/deals/{id}' },
  input: z.object({ id: DealId }),
  output: DeletedSchema,
  async handler({ id }, ctx) {
    const before = await loadDeal(id, true)
    if (ctx.dryRun) return { id, deleted: false }
    await repo.deleteDeal(id)
    ctx.record({ entityType: 'deal', entityId: id, before })
    return { id, deleted: true }
  },
})

export const advanceDealStage = defineOperation({
  name: 'advance_deal_stage',
  title: 'Move a deal to another stage',
  description:
    'Move a deal along the pipeline. Without stage it moves to the next one. Moving to Closed means the contract is signed and the deal becomes a project. Optionally set the next action for the new stage in the same call.',
  scope: 'write',
  idempotent: true,
  http: { method: 'POST', path: '/deals/{id}/stage' },
  input: z.object({
    id: DealId,
    stage: StageSchema.optional().describe('Target stage; omit to move one stage forward'),
    next: DealFields.next.optional().describe('Next action for the new stage'),
    nextDueDate: DealFields.nextDueDate.optional(),
  }),
  output: DealSchema,
  example: { id: 'deal-123', stage: 'Closed', next: 'Send deposit invoice', nextDueDate: 'tomorrow' },
  async handler(input, ctx) {
    return mutateDeal(
      ctx,
      input.id,
      (d) => {
        const target = input.stage ?? nextDealStage(d.stage)
        if (!target) {
          throw new ApiError('validation_failed', `"${d.title}" is already Completed, the last stage`, { field: 'stage' })
        }
        d = withStage(d, target)
        if (input.next !== undefined) {
          d.next = input.next
          d.waiting = false
        }
        if (input.nextDueDate !== undefined) d.nextDueDate = parseDue(input.nextDueDate, ctx.today)
        return d
      },
      { checkNextAction: input.next !== undefined || input.nextDueDate !== undefined }
    )
  },
})

export const setNextAction = defineOperation({
  name: 'set_next_action',
  title: 'Set the next action',
  description:
    'Set what you do next on a deal and when. Clears waiting-on-client. Use after finishing the previous next action, or to fix deals listed under needsYou in get_today.',
  scope: 'write',
  idempotent: true,
  http: { method: 'POST', path: '/deals/{id}/next-action' },
  input: z.object({
    id: DealId,
    next: DealFields.next.min(1),
    nextDueDate: DealFields.nextDueDate,
  }),
  output: DealSchema,
  example: { id: 'deal-123', next: 'Call to confirm scope', nextDueDate: '2026-11-12' },
  async handler(input, ctx) {
    return mutateDeal(
      ctx,
      input.id,
      (d) => {
        d.next = input.next
        d.nextDueDate = parseDue(input.nextDueDate, ctx.today)
        d.waiting = false
        return d
      },
      { checkNextAction: true }
    )
  },
})

export const setWaiting = defineOperation({
  name: 'set_waiting',
  title: 'Mark waiting on client',
  description:
    'waiting: true = the ball is in the client\'s court (no next action needed, shows under Waiting in get_today). waiting: false = it\'s your move again; pass next and nextDueDate unless the deal already has them.',
  scope: 'write',
  idempotent: true,
  http: { method: 'POST', path: '/deals/{id}/waiting' },
  input: z.object({
    id: DealId,
    waiting: z.boolean(),
    next: DealFields.next.optional().describe('When clearing waiting: your next action'),
    nextDueDate: DealFields.nextDueDate.optional(),
  }),
  output: DealSchema,
  example: { id: 'deal-123', waiting: true },
  async handler(input, ctx) {
    return mutateDeal(
      ctx,
      input.id,
      (d) => {
        d.waiting = input.waiting
        if (input.next !== undefined) d.next = input.next
        if (input.nextDueDate !== undefined) d.nextDueDate = parseDue(input.nextDueDate, ctx.today)
        return d
      },
      { checkNextAction: true }
    )
  },
})

export const addNote = defineOperation({
  name: 'add_note',
  title: 'Add to deal notes',
  description:
    'Write to a deal\'s Markdown notes. mode "append" (default) adds a dated paragraph at the end; "replace" overwrites the whole note. Use for call summaries, decisions, client details. There is no activity log; notes are the record.',
  scope: 'write',
  http: { method: 'POST', path: '/deals/{id}/notes' },
  input: z.object({
    id: DealId,
    text: z.string().trim().min(1).max(20000),
    mode: z.enum(['append', 'replace']).optional().default('append'),
  }),
  output: DealSchema,
  example: { id: 'deal-123', text: 'Call: client wants a blog section, budget unchanged.' },
  async handler(input, ctx) {
    return mutateDeal(ctx, input.id, (d) => {
      if (input.mode === 'replace') {
        d.notes = input.text
      } else {
        const stamp = `**${getDateString(ctx.today)}**`
        d.notes = [d.notes?.trimEnd(), `${stamp} ${input.text}`].filter(Boolean).join('\n\n')
      }
      return d
    })
  },
})
