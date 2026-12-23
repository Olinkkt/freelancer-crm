'use client'

import { useEffect } from 'react'
import { FileText } from 'lucide-react'
import { NotesEditor } from '@/components/notes/notes-editor'
import { Modal } from '@/components/ui/modal'
import type { Deal } from '@/lib/crm-types'
import { matches } from '@/lib/shortcuts'
import { AUTOSAVE_LABELS, useNotesAutosave, type SaveNotes } from '@/lib/use-notes-autosave'
import { useShortcuts } from '@/lib/use-shortcuts'

interface NotesModalProps {
  deal: Deal
  /** Every deal, to switch between notes without closing */
  deals: Deal[]
  onSwitch: (dealId: string) => void
  onClose: () => void
  onSave: SaveNotes
}

/** A deal's notes. Saves while you type; closing or switching saves whatever is left. */
export function NotesModal({ deal, deals, onSwitch, onClose, onSave }: NotesModalProps) {
  return (
    <Modal
      title={`Notes · ${deal.title}`}
      icon={<FileText size={15} className="text-[#266df0] shrink-0" />}
      actions={
        deals.length > 1 && (
          <select
            aria-label="Deal"
            value={deal.id}
            onChange={(e) => onSwitch(e.target.value)}
            className="max-w-[200px] truncate px-2.5 py-1 text-[11px] font-medium bg-white border border-[#e4e7ec] rounded-[7px] text-[#1c1d1f]"
          >
            {deals.map((d) => (
              <option key={d.id} value={d.id}>
                {d.contactName}: {d.title}
              </option>
            ))}
          </select>
        )
      }
      size="editor"
      onClose={onClose}
    >
      <DealNotes key={deal.id} deal={deal} onSave={onSave} />
    </Modal>
  )
}

function DealNotes({ deal, onSave }: Pick<NotesModalProps, 'deal' | 'onSave'>) {
  const { text, state, edit, flush } = useNotesAutosave(deal.id, deal.notes ?? '', onSave)
  const shortcuts = useShortcuts()

  // On the window, so the save shortcut also works in preview mode, where nothing is focused
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!matches(e, shortcuts.save)) return
      e.preventDefault()
      flush()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [shortcuts.save, flush])

  return (
    <>
      <div className="p-4 flex flex-col flex-1 min-h-0">
        <NotesEditor notes={text} onChangeNotes={edit} />
      </div>
      <footer className="px-4 py-2.5 bg-[#fafbfc] border-t border-[#edf0f3] text-right text-[11px] text-slate-600" aria-live="polite">
        {AUTOSAVE_LABELS[state]}
      </footer>
    </>
  )
}
