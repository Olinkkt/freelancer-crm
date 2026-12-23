import { z } from 'zod'
import * as repo from '@/lib/db/repository'
import { notFound } from '../errors'
import { defineOperation } from '../registry'
import { FollowUpSchema } from '../schemas'
import { loadDeal } from './helpers'

export const createFollowUp = defineOperation({
  name: 'create_follow_up',
  title: 'Create a follow-up',
  description: 'Add a standalone reminder for today. Prefer set_next_action on a deal.',
  scope: 'write',
  mcp: false,
  http: { method: 'POST', path: '/follow-ups', status: 201 },
  input: z.object({
    action: z.string().trim().min(1).max(200),
    company: z.string().trim().max(100).optional().describe('Label, e.g. the client name'),
    dealId: z.string().optional(),
  }),
  output: FollowUpSchema,
  async handler(input, ctx) {
    if (input.dealId) await loadDeal(input.dealId, true)
    if (ctx.dryRun) {
      return { id: 'dry-run', day: 'Today', company: input.company ?? 'Workspace', action: input.action, time: '14:00', tone: 'urgent', completed: false }
    }
    const [created] = await repo.syncTodos([input.action], input.company || 'Workspace', input.dealId)
    ctx.record({ entityType: 'follow_up', entityId: created.id, after: created })
    return created
  },
})

export const toggleFollowUp = defineOperation({
  name: 'toggle_follow_up',
  title: 'Complete or reopen a follow-up',
  description: 'Flip a standalone follow-up between done and open. Deal next actions are changed with set_next_action instead.',
  scope: 'write',
  mcp: false,
  http: { method: 'POST', path: '/follow-ups/{id}/toggle' },
  input: z.object({ id: z.string().min(1) }),
  output: z.object({ id: z.string(), completed: z.boolean() }),
  async handler({ id }, ctx) {
    const { followUps } = await repo.getWorkspaceData()
    const before = followUps.find((f) => f.id === id)
    if (!before) throw notFound('Follow-up', id, 'Call list_follow_ups to find the id.')
    if (ctx.dryRun) return { id, completed: !before.completed }
    const completed = await repo.toggleFollowUp(id)
    if (completed === null) throw notFound('Follow-up', id, 'Call list_follow_ups to find the id.')
    ctx.record({ entityType: 'follow_up', entityId: id, before, after: { ...before, completed } })
    return { id, completed }
  },
})
