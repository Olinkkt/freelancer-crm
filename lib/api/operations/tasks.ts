import { z } from 'zod'
import { type DeliverableItem } from '@/lib/crm-types'
import { ApiError } from '../errors'
import { defineOperation } from '../registry'
import { BoardColumnSchema, DealSchema, DeletedSchema, DueDateInput, TaskSchema } from '../schemas'
import { newId, parseDue, mutateDeal, taskStatusFor, findTask, DealId } from './helpers'

export const addTask = defineOperation({
  name: 'add_task',
  title: 'Add a task',
  description:
    'Add a card to a deal\'s task board. section "deliverables" (default) = your work; "podklady" = client materials, something the client owes you (logo, texts, access). Not for the next action; use set_next_action for that.',
  scope: 'write',
  http: { method: 'POST', path: '/deals/{id}/tasks', status: 201 },
  input: z.object({
    id: DealId,
    title: z.string().trim().min(1).max(200),
    description: z.string().max(10000).optional().describe('Markdown'),
    section: z.enum(['deliverables', 'podklady']).optional().default('deliverables'),
    column: BoardColumnSchema.optional().default('todo'),
    dueDate: DueDateInput.optional(),
  }),
  output: z.object({ task: TaskSchema, deal: DealSchema }),
  example: { id: 'deal-123', title: 'Homepage design', column: 'todo' },
  async handler(input, ctx) {
    const task: DeliverableItem = {
      id: newId('task'),
      title: input.title,
      description: input.description,
      status: taskStatusFor(input.column),
      column: input.column as DeliverableItem['column'],
      section: input.section,
      dueDate: parseDue(input.dueDate, 'dueDate'),
    }
    const deal = await mutateDeal(ctx, input.id, (d) => {
      if ((d.deliverables?.length ?? 0) >= 200) {
        throw new ApiError('validation_failed', 'A deal can hold at most 200 tasks')
      }
      d.deliverables = [...(d.deliverables ?? []), task]
      return d
    })
    return { task, deal }
  },
})

export const updateTask = defineOperation({
  name: 'update_task',
  title: 'Update or move a task',
  description:
    'Change a task: move it between board columns (todo, waiting, blocked, done), rename it, edit its description or due date, or record client sign-off. column "done" marks it Done.',
  scope: 'write',
  idempotent: true,
  http: { method: 'PATCH', path: '/deals/{id}/tasks/{taskId}' },
  input: z.object({
    id: DealId,
    taskId: z.string().min(1),
    title: z.string().trim().min(1).max(200).optional(),
    description: z.string().max(10000).optional(),
    column: BoardColumnSchema.optional(),
    dueDate: DueDateInput.nullable().optional(),
    clientSignOff: z.boolean().optional(),
  }),
  output: z.object({ task: TaskSchema, deal: DealSchema }),
  example: { id: 'deal-123', taskId: 'task-456', column: 'done' },
  async handler(input, ctx) {
    let updated: DeliverableItem | undefined
    const deal = await mutateDeal(ctx, input.id, (d) => {
      const task = findTask(d, input.taskId)
      if (input.title !== undefined) task.title = input.title
      if (input.description !== undefined) task.description = input.description
      if (input.column !== undefined) {
        task.column = input.column as DeliverableItem['column']
        task.status = taskStatusFor(input.column)
      }
      if (input.dueDate !== undefined) task.dueDate = parseDue(input.dueDate, 'dueDate')
      if (input.clientSignOff !== undefined) task.clientSignOff = input.clientSignOff
      updated = task
      return d
    })
    return { task: updated!, deal }
  },
})

export const deleteTask = defineOperation({
  name: 'delete_task',
  title: 'Delete a task',
  description: 'Remove a task from a deal. Prefer moving it to done; delete only mistakes or duplicates.',
  scope: 'write',
  destructive: true,
  http: { method: 'DELETE', path: '/deals/{id}/tasks/{taskId}' },
  input: z.object({ id: DealId, taskId: z.string().min(1) }),
  output: DeletedSchema,
  async handler(input, ctx) {
    await mutateDeal(ctx, input.id, (d) => {
      findTask(d, input.taskId)
      d.deliverables = (d.deliverables ?? []).filter((t) => t.id !== input.taskId)
      return d
    })
    return { id: input.taskId, deleted: !ctx.dryRun }
  },
})

// -------------------------------------------------------------
// Invoices
// -------------------------------------------------------------
