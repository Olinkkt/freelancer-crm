import { useCallback, useEffect, useRef, useState } from 'react'

export type AutosaveState = 'idle' | 'saving' | 'saved'

/**
 * Debounced autosave for deal notes, shared by the notes modal and the ⌘K
 * scratchpad. Pending text remembers which deal it belongs to, so switching
 * deals mid-typing saves it to the right one.
 */
export function useNotesAutosave(save: (dealId: string, notes: string) => void, delayMs = 600) {
  const [state, setState] = useState<AutosaveState>('idle')
  const pending = useRef<{ dealId: string; notes: string } | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const saveRef = useRef(save)
  saveRef.current = save

  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    const p = pending.current
    if (!p) return
    pending.current = null
    saveRef.current(p.dealId, p.notes)
    setState('saved')
  }, [])

  const queue = useCallback(
    (dealId: string, notes: string) => {
      pending.current = { dealId, notes }
      setState('saving')
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(flush, delayMs)
    },
    [flush, delayMs]
  )

  // Never drop typed text on unmount
  useEffect(() => flush, [flush])

  return { state, setState, queue, flush }
}
