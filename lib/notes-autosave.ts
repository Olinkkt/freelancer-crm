export type AutosaveState = 'idle' | 'saving' | 'saved' | 'failed'

interface NotesAutosaveOptions {
  stored: string
  /** Saves an edit that started from `base`. Resolves to the text now stored, or null if it failed. */
  save: (notes: string, base: string) => Promise<string | null>
  /** The text or the state changed */
  onChange: (text: string, state: AutosaveState) => void
  delayMs?: number
}

/**
 * Debounced autosave of one deal's notes, without React so it can be tested. An agent may
 * write to the same notes meanwhile: `save` merges, and the merged text is shown once
 * typing stops.
 */
export function createNotesAutosave({ stored, save, onChange, delayMs = 600 }: NotesAutosaveOptions) {
  /** The newest text, and the stored text it grew from */
  let typed = stored
  let base = stored
  /** Typed but not sent yet */
  let dirty = false
  let inFlight = false
  let state: AutosaveState = 'idle'
  let timer: ReturnType<typeof setTimeout> | undefined
  let running = Promise.resolve()

  const change = (text: string, next: AutosaveState) => {
    typed = text
    state = next
    onChange(typed, state)
  }

  const run = async () => {
    if (!dirty) return
    const sent = typed
    dirty = false
    inFlight = true
    const saved = await save(sent, base)
    inFlight = false
    if (saved === null) {
      dirty = true
      change(typed, 'failed')
    } else if (typed === sent) {
      base = saved
      change(saved, 'saved')
    } else {
      // More was typed meanwhile: that text is still on its way
      base = sent
    }
  }

  /** Saves now. One save at a time, or the second would not know what the first one stored. */
  const flush = () => {
    clearTimeout(timer)
    running = running.then(run)
    return running
  }

  return {
    flush,
    edit(text: string) {
      dirty = true
      change(text, 'saving')
      clearTimeout(timer)
      timer = setTimeout(flush, delayMs)
    },
    /** The stored notes changed elsewhere: show them, unless something here is not saved yet */
    sync(text: string) {
      if (dirty || inFlight || text === typed) return
      base = text
      change(text, state)
    },
    current: () => ({ text: typed, state }),
    /** What the server may not have yet, or null */
    unsaved: () => (dirty || inFlight ? { notes: typed, base } : null),
    hasFailed: () => state === 'failed',
  }
}
