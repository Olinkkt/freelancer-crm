import { cardColumn, type BoardColumnId, type DeliverableItem } from '@/lib/crm-types'

/**
 * One change to a deal's tasks or client materials. The browser sends the change, not
 * the whole list, so it can't undo what an agent did to the other tasks meanwhile.
 */
export type TaskChange =
  | { type: 'add'; task: DeliverableItem }
  | { type: 'edit'; id: string; title?: string; description?: string }
  /** To the end of a column, or in front of another card */
  | { type: 'move'; id: string; column: BoardColumnId; beforeId?: string }
  | { type: 'delete'; id: string }

export const MAX_TASKS = 200

export const taskStatusFor = (column: BoardColumnId): DeliverableItem['status'] => (column === 'done' ? 'Done' : 'Pending')

/** The list after a change. A task that is already gone leaves it as it was. */
export function applyTaskChange(items: DeliverableItem[], change: TaskChange): DeliverableItem[] {
  if (change.type === 'add') return [...items, change.task]
  if (change.type === 'delete') return items.filter((i) => i.id !== change.id)

  const task = items.find((i) => i.id === change.id)
  if (!task) return items

  if (change.type === 'edit') {
    const edited = { ...task }
    if (change.title !== undefined) edited.title = change.title
    if (change.description !== undefined) edited.description = change.description || undefined
    return items.map((i) => (i === task ? edited : i))
  }

  const moved: DeliverableItem = { ...task, column: change.column, status: taskStatusFor(change.column) }
  const rest = items.filter((i) => i !== task)
  let at = change.beforeId ? rest.findIndex((i) => i.id === change.beforeId) : -1
  if (at === -1) at = rest.findLastIndex((i) => cardColumn(i) === change.column) + 1
  return [...rest.slice(0, at), moved, ...rest.slice(at)]
}

/** A field being edited, with the text it started from */
export interface Draft {
  from: string
  text: string
}

/**
 * What to save from a draft: undefined when it was not really edited. Comparing with the
 * task as it is now would write the old text back over a change an agent made meanwhile.
 */
export function editedText(draft: Draft | null): string | undefined {
  const text = draft?.text.trim()
  return text === draft?.from.trim() ? undefined : text
}
