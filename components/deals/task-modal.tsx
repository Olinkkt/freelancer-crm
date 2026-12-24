'use client'

import { useRef, useState } from 'react'
import { Markdown } from '@/components/notes/markdown'
import { Modal } from '@/components/ui/modal'
import { BOARD_COLUMNS, BoardColumnId, DeliverableItem, cardColumn } from '@/lib/crm-types'
import { bindingLabel, matches } from '@/lib/shortcuts'
import { editedText, type Draft } from '@/lib/tasks'
import { useModKey } from '@/lib/use-mod-key'
import { useShortcuts } from '@/lib/use-shortcuts'

type TaskFields = { title?: string; description?: string }

interface TaskModalProps {
  card: DeliverableItem
  onClose: () => void
  /** Resolves to whether it was saved */
  onEdit: (fields: TaskFields) => Promise<boolean>
  onMove: (column: BoardColumnId) => void
}

/** Card details: title, column and a markdown description. */
export function TaskModal({ card, onClose, onEdit, onMove }: TaskModalProps) {
  const shortcuts = useShortcuts()
  const modKey = useModKey()
  // null while a field is only shown: then it follows the card, which an agent may change
  const [title, setTitle] = useState<Draft | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const description = card.description ?? ''

  const startEditing = () => setDraft({ from: description, text: description })

  /** Keeps what was typed unless the server has it. Resolves to whether nothing is left to save. */
  const save = async (): Promise<boolean> => {
    const edited: TaskFields = {}
    const newTitle = editedText(title)
    const newDescription = editedText(draft)
    if (newTitle) edited.title = newTitle
    if (newDescription !== undefined) edited.description = newDescription
    if (Object.keys(edited).length > 0 && !(await onEdit(edited))) return false
    // Leave anything typed during the save
    setTitle((now) => (now === title ? null : now))
    setDraft((now) => (now === draft ? null : now))
    return true
  }

  const closing = useRef(false)
  const close = async () => {
    if (closing.current) return
    closing.current = true
    const saved = await save()
    closing.current = false
    if (saved || window.confirm('Your changes could not be saved. Close and lose them?')) onClose()
  }

  return (
    <Modal
      title="Edit task"
      size="2xl"
      onClose={close}
    >
      <div className="task-modal-body">
        <input
          className="task-title-input"
          value={title?.text ?? card.title}
          maxLength={200}
          aria-label="Title"
          onChange={(e) => setTitle({ from: title?.from ?? card.title, text: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === 'Enter') save()
          }}
        />

        <label className="task-column">
          Column
          <select value={cardColumn(card)} onChange={(e) => onMove(e.target.value as BoardColumnId)}>
            {BOARD_COLUMNS.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </label>

        <div className="task-desc-head">
          Description
          {draft === null && description.trim() && (
            <button type="button" className="task-edit-btn" aria-label="Edit description" onClick={startEditing}>
              Edit
            </button>
          )}
        </div>

        {draft !== null ? (
          <div className="task-desc-edit">
            <textarea
              autoFocus
              aria-label="Description"
              value={draft.text}
              rows={8}
              maxLength={10000}
              placeholder="Add a more detailed description… (Markdown supported)"
              onChange={(e) => setDraft({ ...draft, text: e.target.value })}
              onKeyDown={(e) => {
                if (matches(e, shortcuts.save) || matches(e, shortcuts.submit)) {
                  e.preventDefault()
                  save()
                }
              }}
            />
            <div className="board-add-actions">
              <button type="button" className="board-add-submit" onClick={save}>
                Save
              </button>
              <span className="task-save-hint">{bindingLabel(shortcuts.submit, modKey)}</span>
              <button type="button" className="task-edit-btn" onClick={() => setDraft(null)}>
                Cancel
              </button>
            </div>
          </div>
        ) : description.trim() ? (
          // A click is a shortcut for the Edit button; it holds links and checkboxes, so it can't be a button itself
          <div
            className="notes-md task-desc-view"
            title="Click to edit"
            onClick={(e) => !(e.target as HTMLElement).closest('a, input') && startEditing()}
          >
            <Markdown source={description} onChange={(next) => onEdit({ description: next })} />
          </div>
        ) : (
          <button type="button" className="task-desc-empty" onClick={startEditing}>
            Add a more detailed description…
          </button>
        )}
      </div>
    </Modal>
  )
}
