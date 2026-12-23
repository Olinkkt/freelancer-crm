import { useEffect, useRef, useState } from 'react'
import { createNotesAutosave, type AutosaveState } from '@/lib/notes-autosave'

export const AUTOSAVE_LABELS: Record<AutosaveState, string> = {
  idle: 'Autosaves',
  saving: 'Saving…',
  saved: 'Saved',
  failed: 'Not saved. Keep typing to try again.',
}

/** Saves an edit that started from `base`. Resolves to the text now stored, or null if it failed. */
export type SaveNotes = (dealId: string, notes: string, base: string) => Promise<string | null>

/** Browsers refuse to send more than 64 KB from a page that is closing */
const MAX_LEAVING_BYTES = 60_000

/** The text of one deal's notes with autosave. Mount it once per deal (`key`). */
export function useNotesAutosave(dealId: string, stored: string, save: SaveNotes) {
  const [view, setView] = useState<{ text: string; state: AutosaveState }>({ text: stored, state: 'idle' })
  const saveRef = useRef(save)
  saveRef.current = save
  const [autosave] = useState(() =>
    createNotesAutosave({
      stored,
      save: (notes, base) => saveRef.current(dealId, notes, base),
      onChange: (text, state) => setView({ text, state }),
    })
  )

  useEffect(() => autosave.sync(stored), [autosave, stored])

  // Never drop typed text when the editor or the page closes
  useEffect(() => {
    const leavingBody = () => {
      const unsaved = autosave.unsaved()
      return unsaved && new Blob([JSON.stringify({ dealId, ...unsaved })], { type: 'application/json' })
    }
    // A server action is cut off when the page goes away; a keepalive request is not
    let leaving = false
    const onPageHide = () => {
      leaving = true
      const body = leavingBody()
      if (body && body.size <= MAX_LEAVING_BYTES) {
        fetch('/api/notes', { method: 'POST', body, keepalive: true }).catch(() => {})
      }
    }
    // Ask only when that can't work: the last save failed, or the text is too long to send on the way out
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      const body = leavingBody()
      if (body && (autosave.hasFailed() || body.size > MAX_LEAVING_BYTES)) e.preventDefault()
    }
    // A closing page is hidden right after pagehide; sending the same text again could add it twice
    const onVisibility = () => {
      if (!leaving) void autosave.flush()
    }
    // Back from the browser's back/forward cache
    const onPageShow = () => {
      leaving = false
    }

    window.addEventListener('pagehide', onPageHide)
    window.addEventListener('pageshow', onPageShow)
    window.addEventListener('beforeunload', onBeforeUnload)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pageshow', onPageShow)
      // The page may close while the last save is still on its way
      void autosave.flush().finally(() => {
        window.removeEventListener('pagehide', onPageHide)
        window.removeEventListener('beforeunload', onBeforeUnload)
      })
    }
  }, [autosave, dealId])

  return { ...view, edit: autosave.edit, flush: autosave.flush }
}
