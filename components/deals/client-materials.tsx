'use client'

import { useState } from 'react'
import { Check, X } from 'lucide-react'
import type { DeliverableItem } from '@/lib/crm-types'
import { generateId } from '@/lib/id'
import type { TaskChange } from '@/lib/tasks'

interface ClientMaterialsProps {
  items: DeliverableItem[]
  /** Resolves to whether it was saved */
  onChange: (change: TaskChange) => Promise<boolean>
}

/** What the client owes you: logo, texts, access. Not project tasks, so not on the board. */
export function ClientMaterials({ items, onChange }: ClientMaterialsProps) {
  const [draft, setDraft] = useState('')
  const received = items.filter((i) => i.status === 'Done').length

  return (
    <section className="panel" aria-label="Client materials">
      <p className="section-kicker">
        Client materials{items.length > 0 && ` · ${received}/${items.length} received`}
      </p>
      <ul className="mt-1">
        {items.map((item) => {
          const done = item.status === 'Done'
          return (
            <li key={item.id} className="group flex items-center gap-2 py-1.5 text-[13px]">
              <button
                type="button"
                className={`board-check !mt-0 ${done ? 'on' : ''}`}
                aria-label={`${done ? 'Mark as missing' : 'Mark as received'}: ${item.title}`}
                onClick={() => onChange({ type: 'move', id: item.id, column: done ? 'todo' : 'done' })}
              >
                <Check size={11} strokeWidth={3} />
              </button>
              <span className={`min-w-0 flex-1 break-words ${done ? 'text-slate-600 line-through' : 'text-[#1c1d1f]'}`}>
                {item.title}
              </span>
              <button
                type="button"
                className="p-1 text-slate-600 hover:text-[#1c1d1f] cursor-pointer"
                aria-label={`Remove ${item.title}`}
                onClick={() => {
                  if (window.confirm(`Remove "${item.title}"?`)) onChange({ type: 'delete', id: item.id })
                }}
              >
                <X size={12} />
              </button>
            </li>
          )
        })}
      </ul>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          const title = draft.trim()
          if (!title) return
          setDraft('')
          const saved = await onChange({
            type: 'add',
            task: { id: generateId('task'), title, section: 'podklady', column: 'todo', status: 'Pending' },
          })
          // Give the text back, in front of anything typed meanwhile
          if (!saved) setDraft((typed) => (typed.trim() ? `${title}, ${typed}` : title))
        }}
      >
        <input
          value={draft}
          maxLength={200}
          onChange={(e) => setDraft(e.target.value)}
          aria-label="Add client material"
          placeholder="Add what the client owes you, e.g. Logo"
          className="w-full bg-transparent border-b border-[#edf0f3] focus:border-[#266df0] py-1.5 text-base sm:text-[13px] text-[#1c1d1f] placeholder:text-slate-600 outline-none"
        />
      </form>
    </section>
  )
}
