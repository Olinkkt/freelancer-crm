import { useEffect, useState } from 'react'
import { createNotesAutosave, type AutosaveState } from '@/lib/notes-autosave'

export const AUTOSAVE_LABELS: Record<AutosaveState, string> = {
  idle: 'Autosaves',
  saving: 'Saving…',
  saved: 'Saved',
  failed: 'Not saved yet. Your text is kept; keep typing to try again.',
}

/** Saves an edit that started from `base`. Resolves to the text now stored, or null if it failed. */
export type SaveNotes = (dealId: string, notes: string, base: string) => Promise<string | null>

/** Browsers refuse to send more than 64 KB from a page that is closing */
const MAX_LEAVING_BYTES = 60_000

interface NotesSession {
  autosave: ReturnType<typeof createNotesAutosave>
  save: SaveNotes
  /** Set while an editor shows these notes */
  show: ((view: { text: string; state: AutosaveState }) => void) | null
}

/**
 * Notes being edited, and closed ones the server doesn't have yet: a failed save must not
 * lose the text, so it stays here and is there again when the notes are opened.
 */
const sessions = new Map<string, NotesSession>()

function createSession(dealId: string, stored: string, save: SaveNotes): NotesSession {
  const session: NotesSession = {
    save,
    show: null,
    autosave: createNotesAutosave({
      stored,
      save: (notes, base) => session.save(dealId, notes, base),
      onChange: (text, state) => session.show?.({ text, state }),
    }),
  }
  return session
}

/** Saves what is left, then forgets the notes unless they are open or still not saved */
async function settle(dealId: string, session: NotesSession) {
  await session.autosave.flush()
  if (!session.show && !session.autosave.unsaved() && sessions.get(dealId) === session) sessions.delete(dealId)
}

/** The deal is gone, so there is nothing left to save its notes to */
export const forgetNotes = (dealId: string) => sessions.delete(dealId)

let listening = false

/** Never drop typed text when the page closes. Once per page, for every set of notes. */
function listen() {
  if (listening) return
  listening = true

  const saveAll = () => sessions.forEach((session, dealId) => void settle(dealId, session))
  const unsavedBodies = () =>
    [...sessions].flatMap(([dealId, { autosave }]) => {
      const unsaved = autosave.unsaved()
      if (!unsaved) return []
      return { failed: autosave.hasFailed(), body: new Blob([JSON.stringify({ dealId, ...unsaved })], { type: 'application/json' }) }
    })

  // A server action is cut off when the page goes away; a keepalive request is not
  let leaving = false
  window.addEventListener('pagehide', () => {
    leaving = true
    for (const { body } of unsavedBodies()) {
      if (body.size <= MAX_LEAVING_BYTES) fetch('/api/notes', { method: 'POST', body, keepalive: true }).catch(() => {})
    }
  })
  // Back from the browser's back/forward cache
  window.addEventListener('pageshow', () => {
    leaving = false
  })
  // Ask only when that can't work: the last save failed, or the text is too long to send on the way out
  window.addEventListener('beforeunload', (e) => {
    if (unsavedBodies().some(({ failed, body }) => failed || body.size > MAX_LEAVING_BYTES)) e.preventDefault()
  })
  // A closing page is hidden right after pagehide; sending the same text again could add it twice
  document.addEventListener('visibilitychange', () => {
    if (!leaving) saveAll()
  })
  window.addEventListener('online', saveAll)
}

/** The text of one deal's notes with autosave. Mount it once per deal (`key`). */
export function useNotesAutosave(dealId: string, stored: string, save: SaveNotes) {
  const [session] = useState(() => sessions.get(dealId) ?? createSession(dealId, stored, save))
  const { autosave } = session
  const [view, setView] = useState(autosave.current)

  useEffect(() => {
    session.save = save
  }, [session, save])

  useEffect(() => {
    listen()
    sessions.set(dealId, session)
    session.show = setView
    setView(session.autosave.current())
    // Left over from a save that failed: try again
    if (session.autosave.unsaved()) void session.autosave.flush()
    return () => {
      session.show = null
      void settle(dealId, session)
    }
  }, [dealId, session])

  useEffect(() => autosave.sync(stored), [autosave, stored])

  return { ...view, edit: autosave.edit, flush: autosave.flush }
}
