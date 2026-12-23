'use client'

import { useShortcuts } from '@/lib/use-shortcuts'
import { matches } from '@/lib/shortcuts'
import { onTabListKeyDown } from '@/lib/tab-keys'
import { useEffect, useRef, useState } from 'react'
import { Markdown } from '@/components/notes/markdown'

interface NotesEditorProps {
  notes: string
  onChangeNotes: (notes: string) => void
}

/** Markdown notes: Preview / Edit tabs. */
export function NotesEditor({ notes = '', onChangeNotes }: NotesEditorProps) {
  const [mode, setMode] = useState<'write' | 'preview'>(notes.trim() ? 'preview' : 'write')
  const areaRef = useRef<HTMLTextAreaElement>(null)
  const shortcuts = useShortcuts()

  useEffect(() => {
    if (mode === 'write') areaRef.current?.focus()
  }, [mode])

  return (
    <div
      className="flex flex-col flex-1 min-h-0"
      onKeyDown={(e) => {
        if (matches(e, shortcuts.togglePreview)) {
          e.preventDefault()
          setMode((m) => (m === 'write' ? 'preview' : 'write'))
        }
      }}
    >
      <div className="flex items-center gap-1 mb-2 text-[11px]" role="tablist" aria-label="Notes view" onKeyDown={onTabListKeyDown}>
        {(['preview', 'write'] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={mode === m}
            tabIndex={mode === m ? 0 : -1}
            onClick={() => setMode(m)}
            className={`px-2.5 py-1 rounded-[6px] font-medium capitalize cursor-pointer ${
              mode === m ? 'bg-[#edf0f3] text-[#1c1d1f]' : 'text-slate-700 hover:text-[#1c1d1f]'
            }`}
          >
            {m === 'write' ? 'edit' : m}
          </button>
        ))}
        <span className="ml-auto text-slate-700">Markdown</span>
      </div>

      {mode === 'write' ? (
        <textarea
          ref={areaRef}
          aria-label="Notes"
          value={notes}
          onChange={(e) => onChangeNotes(e.target.value)}
          placeholder={'Write your notes…\n\n# Heading   - list   - [ ] task   **bold**'}
          className="flex-1 min-h-[50vh] w-full p-4 border border-[#e4e7ec] rounded-[10px] text-[13px] text-[#1c1d1f] placeholder:text-slate-700 focus:outline-none focus:border-[#266df0] focus:ring-2 focus:ring-[#266df0]/15 leading-relaxed font-mono resize-none"
        />
      ) : (
        <div className="notes-md flex-1 min-h-[50vh] overflow-y-auto p-4 border border-[#e4e7ec] rounded-[10px] text-[13px] text-[#1c1d1f]">
          {notes.trim() ? (
            <Markdown source={notes} onChange={onChangeNotes} />
          ) : (
            <p className="text-slate-700">Nothing to preview yet.</p>
          )}
        </div>
      )}
    </div>
  )
}
