'use client'

import { useEffect, useRef } from 'react'
import { ShortcutId, eventToStep, hasModifier } from '@/lib/shortcuts'
import { useShortcuts } from '@/lib/use-shortcuts'

const CHORD_TIMEOUT_MS = 1200

interface Options {
  /** Off on the loading, setup and passcode screens */
  enabled: boolean
  /** What each global shortcut does */
  actions: Partial<Record<ShortcutId, () => void>>
  /** Works anywhere, even inside a field or over a modal */
  togglePalette: () => void
  /** Esc with nothing open on top */
  onEscape?: () => void
}

const isField = (el: HTMLElement) => el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)

/** Focus the next or previous list row; Enter opens the focused one natively */
function moveRowFocus(delta: 1 | -1): boolean {
  const rows = [...document.querySelectorAll<HTMLElement>('[data-nav-row]:not(:disabled)')]
  if (rows.length === 0) return false
  const current = rows.indexOf(document.activeElement as HTMLElement)
  rows[current === -1 ? 0 : Math.min(Math.max(current + delta, 0), rows.length - 1)].focus()
  return true
}

/** Global keyboard shortcuts, including two-key chords and j / k row movement */
export function useGlobalShortcuts(options: Options) {
  const shortcuts = useShortcuts()
  // The listener is added once and reads the current values through a ref
  const latest = useRef({ ...options, shortcuts })
  latest.current = { ...options, shortcuts }

  useEffect(() => {
    /** First key of a chord ("g" in "g d"), until the second one or the timeout */
    let chord: { first: string; timer: ReturnType<typeof setTimeout> } | null = null
    const takeChord = () => {
      const first = chord?.first
      if (chord) clearTimeout(chord.timer)
      chord = null
      return first
    }

    const onKey = (e: KeyboardEvent) => {
      // A modal, menu or dropdown already used the key
      if (e.defaultPrevented || !latest.current.enabled) return
      const step = eventToStep(e)
      if (!step) return
      const { actions, togglePalette, onEscape, shortcuts } = latest.current

      if (step === shortcuts.palette) {
        e.preventDefault()
        togglePalette()
        return
      }

      if (isField(e.target as HTMLElement) && !hasModifier(step)) return
      // Open dialogs handle their own keys
      if (document.querySelector('[role="dialog"]')) return

      if (step === 'escape') {
        onEscape?.()
        return
      }

      const run = (binding: string) => {
        const id = (Object.keys(actions) as ShortcutId[]).find((id) => shortcuts[id] === binding)
        if (!id) return false
        e.preventDefault()
        actions[id]?.()
        return true
      }

      const first = takeChord()
      if (first && run(`${first} ${step}`)) return
      if (run(step)) return

      if ((step === 'j' || step === 'k') && moveRowFocus(step === 'j' ? 1 : -1)) {
        e.preventDefault()
        return
      }

      if ((Object.keys(actions) as ShortcutId[]).some((id) => shortcuts[id].startsWith(`${step} `))) {
        e.preventDefault()
        chord = { first: step, timer: setTimeout(takeChord, CHORD_TIMEOUT_MS) }
      }
    }

    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      takeChord()
    }
  }, [])
}
