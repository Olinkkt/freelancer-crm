import { db } from '../client'
import { ensureDbInitialized } from '../init'
import { FollowUpItem } from '@/lib/crm-types'
import { generateId } from '@/lib/id'

// -------------------------------------------------------------
// FOLLOW-UPS REPOSITORY
// -------------------------------------------------------------
/** Whether it is completed now; null when it does not exist */
export async function toggleFollowUp(id: string): Promise<boolean | null> {
  await ensureDbInitialized()

  const existing = await db.selectFrom('follow_ups').select('completed').where('id', '=', id).executeTakeFirst()

  if (!existing) return null

  const newStatus = existing.completed === 1 ? 0 : 1

  await db.updateTable('follow_ups').set({ completed: newStatus }).where('id', '=', id).execute()

  return newStatus === 1
}

export async function syncTodos(
  todos: string[],
  companyName: string = 'Workspace',
  dealId?: string,
): Promise<FollowUpItem[]> {
  await ensureDbInitialized()

  const now = new Date().toISOString()
  const created: FollowUpItem[] = []

  for (let i = 0; i < todos.length; i++) {
    const todo = todos[i]
    if (!todo.trim()) continue

    const fuId = generateId('fu')
    await db
      .insertInto('follow_ups')
      .values({
        id: fuId,
        deal_id: dealId || null,
        day: 'Today',
        company: companyName,
        action: todo.trim(),
        time: '14:00',
        tone: 'urgent',
        completed: 0,
        created_at: now,
      })
      .execute()

    created.push({
      id: fuId,
      day: 'Today',
      company: companyName,
      action: todo.trim(),
      time: '14:00',
      tone: 'urgent',
      completed: false,
    })
  }

  return created
}

export async function updateFollowUp(followUp: FollowUpItem): Promise<FollowUpItem | null> {
  await ensureDbInitialized()
  const result = await db
    .updateTable('follow_ups')
    .set({
      company: followUp.company,
      action: followUp.action,
      day: followUp.day,
      time: followUp.time,
      tone: followUp.tone || 'normal',
    })
    .where('id', '=', followUp.id)
    .executeTakeFirst()
  return Number(result.numUpdatedRows) ? followUp : null
}

export async function deleteFollowUp(id: string): Promise<boolean> {
  await ensureDbInitialized()
  const result = await db.deleteFrom('follow_ups').where('id', '=', id).execute()
  return Number(result[0]?.numDeletedRows ?? 0) > 0
}
