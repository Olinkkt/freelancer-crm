'use client'

import { useState } from 'react'
import { flushSync } from 'react-dom'
import { AlignLeft, Check, Plus, X } from 'lucide-react'
import { TaskModal } from '@/components/deals/task-modal'
import { BOARD_COLUMNS, BoardColumnId, DeliverableItem, cardColumn } from '@/lib/crm-types'
import { generateId } from '@/lib/id'
import { taskStatusFor, type TaskChange } from '@/lib/tasks'

interface DealBoardProps {
  items: DeliverableItem[]
  /** Resolves to whether it was saved */
  onChange: (change: TaskChange) => Promise<boolean>
}

/** Trello-style task board for one deal: To do → Waiting → Blocked → Done. Drag cards between columns, or pick the column in the card. */
export function DealBoard({ items, onChange }: DealBoardProps) {
  const [dragId, setDragId] = useState<string | null>(null)
  const [overCol, setOverCol] = useState<BoardColumnId | null>(null)
  const [addingIn, setAddingIn] = useState<BoardColumnId | null>(null)
  const [draft, setDraft] = useState('')
  const [openId, setOpenId] = useState<string | null>(null)
  const openCard = items.find((i) => i.id === openId)

  const moveCard = (id: string, column: BoardColumnId, beforeId?: string) =>
    onChange({ type: 'move', id, column, beforeId })

  const focusComposer = (column: BoardColumnId) =>
    requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>(`[data-composer="${column}"] textarea`)?.focus())

  const addCard = async (column: BoardColumnId) => {
    const title = draft.trim()
    setDraft('')
    setAddingIn(null)
    if (!title) return
    const task = { id: generateId('task'), title, column, status: taskStatusFor(column) }
    if (await onChange({ type: 'add', task })) return
    // Give the text back, in front of anything typed meanwhile
    // At once, because a closed composer can't take the focus
    flushSync(() => {
      setDraft((typed) => (typed.trim() ? `${title}\n${typed}` : title))
      setAddingIn((open) => open ?? column)
    })
    // Unless something else is in use by now
    const focused = document.activeElement
    if (!focused || focused === document.body || focused.closest('[data-composer]')) focusComposer(column)
  }

  return (
    <section className="board" aria-label="Task board">
      {BOARD_COLUMNS.map((col) => {
        const cards = items.filter((i) => cardColumn(i) === col.id)
        return (
          <div
            key={col.id}
            className={`board-col ${overCol === col.id ? 'over' : ''}`}
            onDragOver={(e) => {
              if (!dragId) return
              e.preventDefault()
              setOverCol(col.id)
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node)) setOverCol(null)
            }}
            onDrop={(e) => {
              e.preventDefault()
              if (dragId) moveCard(dragId, col.id)
              setDragId(null)
              setOverCol(null)
            }}
          >
            <header className="board-col-head">
              <h3>{col.label}</h3>
              <span className="tabular-nums">{cards.length}</span>
            </header>

            <div className="board-cards">
              {cards.map((card) => (
                <div
                  key={card.id}
                  draggable
                  onClick={() => setOpenId(card.id)}
                  className={`board-card ${dragId === card.id ? 'dragging' : ''}`}
                  onDragStart={() => setDragId(card.id)}
                  onDragEnd={() => {
                    setDragId(null)
                    setOverCol(null)
                  }}
                  onDragOver={(e) => {
                    if (!dragId || dragId === card.id) return
                    e.stopPropagation()
                    e.preventDefault()
                    setOverCol(col.id)
                  }}
                  onDrop={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    if (dragId && dragId !== card.id) moveCard(dragId, col.id, card.id)
                    setDragId(null)
                    setOverCol(null)
                  }}
                >
                  <button
                    type="button"
                    className={`board-check ${col.id === 'done' ? 'on' : ''}`}
                    aria-label={`Mark "${card.title}" as ${col.id === 'done' ? 'to do' : 'done'}`}
                    onClick={(e) => {
                      e.stopPropagation()
                      moveCard(card.id, col.id === 'done' ? 'todo' : 'done')
                    }}
                  >
                    <Check size={11} strokeWidth={3} />
                  </button>
                  {/* Not a <button>: Firefox won't start a drag from one */}
                  <span
                    className="board-card-body"
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key !== 'Enter' && e.key !== ' ') return
                      e.preventDefault()
                      setOpenId(card.id)
                    }}
                  >
                    <span className={col.id === 'done' ? 'done' : ''}>{card.title}</span>
                    {card.description?.trim() && <AlignLeft size={13} className="board-card-icon" aria-label="Has description" />}
                  </span>
                  <button
                    type="button"
                    className="board-remove"
                    aria-label={`Delete "${card.title}"`}
                    onClick={(e) => {
                      e.stopPropagation()
                      if (window.confirm(`Delete "${card.title}"?`)) onChange({ type: 'delete', id: card.id })
                    }}
                  >
                    <X size={12} />
                  </button>
                </div>
              ))}
            </div>

            <div className="board-composer" data-open={addingIn === col.id} data-composer={col.id} inert={addingIn !== col.id}>
              <form
                className="board-add-form"
                onSubmit={(e) => {
                  e.preventDefault()
                  addCard(col.id)
                }}
                onBlur={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node) && !draft.trim()) setAddingIn(null)
                }}
              >
                <textarea
                  rows={2}
                  value={draft}
                  aria-label={`New card in ${col.label}`}
                  placeholder="Enter a title for this card"
                  maxLength={200}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault()
                      addCard(col.id)
                    } else if (e.key === 'Escape') {
                      e.stopPropagation()
                      setDraft('')
                      setAddingIn(null)
                    }
                  }}
                />
                <div className="board-add-actions">
                  <button type="submit" className="board-add-submit">
                    Add card
                  </button>
                  <button
                    type="button"
                    className="board-add-cancel"
                    aria-label="Cancel"
                    onClick={() => {
                      setDraft('')
                      setAddingIn(null)
                    }}
                  >
                    <X size={16} />
                  </button>
                </div>
              </form>
            </div>
            {addingIn !== col.id && (
              <button
                type="button"
                className="board-add"
                onClick={() => {
                  setDraft('')
                  setAddingIn(col.id)
                  focusComposer(col.id)
                }}
              >
                <Plus size={14} /> Add card
              </button>
            )}
          </div>
        )
      })}
      {openCard && (
        <TaskModal
          card={openCard}
          onClose={() => setOpenId(null)}
          onEdit={(fields) => onChange({ type: 'edit', id: openCard.id, ...fields })}
          onMove={(column) => moveCard(openCard.id, column)}
        />
      )}
    </section>
  )
}
