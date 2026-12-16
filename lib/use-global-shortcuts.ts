'use client'

import { useEffect, useRef, type Dispatch, type SetStateAction } from 'react'
import { useModKey } from '@/lib/use-mod-key'
import { useShortcuts } from '@/lib/use-shortcuts'
import { ShortcutId, bindingLabel, eventToStep, hasModifier } from '@/lib/shortcuts'

interface Options {
  activeView: string
  dealReturnView: string
  isPaletteOpen: boolean
  notesDealId: string | null
  isShortcutsOpen: boolean
  isNewDealOpen: boolean
  isNewContactOpen: boolean
  /** A modal opened from a list row is up, so j / k must not move the list behind it */
  isRowModalOpen: boolean
  setActiveView: (view: string) => void
  setOpenDealId: (id: string | null) => void
  setIsPaletteOpen: Dispatch<SetStateAction<boolean>>
  setIsShortcutsOpen: (open: boolean) => void
  setIsNewDealOpen: (open: boolean) => void
  setIsNewContactOpen: (open: boolean) => void
  addToast: (message: string, shortcut?: string) => void
}

/** Global keyboard shortcuts, including two-key chords and j / k row movement */
export function useGlobalShortcuts({
  activeView,
  dealReturnView,
  isPaletteOpen,
  notesDealId,
  isShortcutsOpen,
  isNewDealOpen,
  isNewContactOpen,
  isRowModalOpen,
  setActiveView,
  setOpenDealId,
  setIsPaletteOpen,
  setIsShortcutsOpen,
  setIsNewDealOpen,
  setIsNewContactOpen,
  addToast,
}: Options) {
  const modKey = useModKey()
  const shortcuts = useShortcuts()

  // Two-key chord navigation state ("G" then another key)
  const pendingChordRef = useRef<string | null>(null)
  const chordTimeoutRef = useRef<NodeJS.Timeout | null>(null)

  // Global Keyboard Shortcuts Listener
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      const isInput =
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.isContentEditable

      const step = eventToStep(e)
      if (!step) return

      // Palette toggle works anywhere, even inside fields
      if (step === shortcuts.palette) {
        e.preventDefault()
        setIsPaletteOpen((prev) => !prev)
        return
      }

      // Inside a field, only shortcuts with Ctrl/⌘/Alt may fire
      if (isInput && !hasModifier(step)) return

      // If any modal/drawer is open, handle ESC to close
      const isBlockingModalOpen =
        isPaletteOpen ||
        notesDealId !== null ||
        isShortcutsOpen ||
        isNewDealOpen ||
        isNewContactOpen

      if (e.key === 'Escape') {
        if (isPaletteOpen) setIsPaletteOpen(false)
        if (isShortcutsOpen) setIsShortcutsOpen(false)
        if (isNewDealOpen) setIsNewDealOpen(false)
        if (isNewContactOpen) setIsNewContactOpen(false)
        if (!isBlockingModalOpen && activeView === 'Deal') {
          setOpenDealId(null)
          setActiveView(dealReturnView)
        }
        return
      }

      // If a blocking modal is open, don't trigger global background hotkeys
      if (isBlockingModalOpen) return

      const actions: Partial<Record<ShortcutId, () => void>> = {
        help: () => setIsShortcutsOpen(true),
        newDeal: () => {
          setIsNewDealOpen(true)
          addToast('Quick Capture Deal', bindingLabel(shortcuts.newDeal, modKey))
        },
        newClient: () => {
          setIsNewContactOpen(true)
          addToast('Quick Capture Client', bindingLabel(shortcuts.newClient, modKey))
        },
        goHome: () => goTo('Home', 'goHome'),
        goDeals: () => goTo('Deals', 'goDeals'),
        goClients: () => goTo('Clients', 'goClients'),
        goSettings: () => goTo('Settings', 'goSettings'),
      }
      const goTo = (view: string, id: ShortcutId) => {
        setActiveView(view)
        addToast(`Navigated to ${view}`, bindingLabel(shortcuts[id], modKey))
      }
      const ids = Object.keys(actions) as ShortcutId[]

      // Second key of a chord
      const first = pendingChordRef.current
      if (first) {
        if (chordTimeoutRef.current) clearTimeout(chordTimeoutRef.current)
        pendingChordRef.current = null
        const hit = ids.find((id) => shortcuts[id] === `${first} ${step}`)
        if (hit) {
          e.preventDefault()
          actions[hit]?.()
          return
        }
      }

      // Single-key shortcut
      const single = ids.find((id) => shortcuts[id] === step)
      if (single) {
        e.preventDefault()
        actions[single]?.()
        return
      }

      // j / k move between list rows; Enter opens the focused one natively
      if (!isRowModalOpen && (step === 'j' || step === 'k')) {
        const rows = [...document.querySelectorAll<HTMLElement>('[data-nav-row]:not(:disabled)')]
        if (rows.length > 0) {
          e.preventDefault()
          const current = rows.indexOf(document.activeElement as HTMLElement)
          const delta = step === 'j' ? 1 : -1
          const next = current === -1 ? 0 : Math.min(Math.max(current + delta, 0), rows.length - 1)
          rows[next].focus()
          return
        }
      }

      // First key of a chord
      if (ids.some((id) => shortcuts[id].startsWith(`${step} `))) {
        e.preventDefault()
        pendingChordRef.current = step
        if (chordTimeoutRef.current) clearTimeout(chordTimeoutRef.current)
        chordTimeoutRef.current = setTimeout(() => {
          pendingChordRef.current = null
        }, 1200)
      }
    }

    window.addEventListener('keydown', handleGlobalKeyDown)
    return () => {
      window.removeEventListener('keydown', handleGlobalKeyDown)
      if (chordTimeoutRef.current) clearTimeout(chordTimeoutRef.current)
    }
  }, [
    isPaletteOpen,
    notesDealId,
    isShortcutsOpen,
    isNewDealOpen,
    isNewContactOpen,
    isRowModalOpen,
    addToast,
    activeView,
    dealReturnView,
    shortcuts,
    modKey,
  ])
}
