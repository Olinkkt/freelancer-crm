'use client'

import { useState } from 'react'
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
  onEdit: (fields: TaskFields) => void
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

  const save = () => {
    const edited: TaskFields = {}
    const newTitle = editedText(title)
    const newDescription = editedText(draft)
    if (newTitle) edited.title = newTitle
    if (newDescription !== undefined) edited.description = newDescription
    if (Object.keys(edited).length > 0) onEdit(edited)
    setTitle(null)
    setDraft(null)
  }

  return (
    <Modal
      title="Edit task"
      size="2xl"
      onClose={() => {
        save()
        onClose()
      }}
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

        <p className="task-desc-head">Description</p>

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
          <div
            className="notes-md task-desc-view"
            role="button"
            tabIndex={0}
            title="Click to edit"
            onClick={(e) => !(e.target as HTMLElement).closest('a, input') && startEditing()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && e.target === e.currentTarget) {
                e.preventDefault()
                startEditing()
              }
            }}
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
