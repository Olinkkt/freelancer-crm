'use client'

import { useEffect, useId, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { matches } from '@/lib/shortcuts'
import { useShortcuts } from '@/lib/use-shortcuts'

const SIZES = { md: 'max-w-md', lg: 'max-w-lg', xl: 'max-w-xl', '2xl': 'max-w-2xl', editor: 'max-w-[920px] h-[84vh]' }

const FOCUSABLE =
  'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'

interface ModalProps {
  title: ReactNode
  onClose: () => void
  /** Runs on the submit shortcut (Ctrl/⌘ + Enter) */
  onSubmit?: () => void
  /** Shown before the title */
  icon?: ReactNode
  subtitle?: ReactNode
  /** Controls next to the close button */
  actions?: ReactNode
  size?: keyof typeof SIZES
  children: ReactNode
}

/**
 * The one modal shell: dimmed backdrop, header, Esc / backdrop / ✕ to close,
 * focus kept inside and handed back afterwards. Mount it only while it is open.
 */
export function Modal({ title, onClose, onSubmit, icon, subtitle, actions, size = 'md', children }: ModalProps) {
  const titleId = useId()
  const panelRef = useRef<HTMLDivElement>(null)
  const shortcuts = useShortcuts()

  // The listeners live as long as the modal, so they read the current props through a ref
  const latest = useRef({ onClose, onSubmit, shortcuts })
  latest.current = { onClose, onSubmit, shortcuts }

  useEffect(() => {
    const panel = panelRef.current
    if (!panel) return
    const opener = document.activeElement as HTMLElement | null
    if (!panel.contains(opener)) (panel.querySelector<HTMLElement>('[data-autofocus]') ?? panel).focus()

    const onKey = (e: KeyboardEvent) => {
      // Something above this modal (a dropdown, the palette) already used the key
      if (e.defaultPrevented || !isTopDialog(panel)) return
      if (e.key === 'Escape') {
        e.preventDefault()
        latest.current.onClose()
      } else if (latest.current.onSubmit && matches(e, latest.current.shortcuts.submit)) {
        e.preventDefault()
        latest.current.onSubmit()
      } else if (e.key === 'Tab') {
        keepFocusInside(panel, e)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      if (opener?.isConnected) opener.focus()
    }
  }, [])

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#10141c]/30"
      // mousedown, not click: letting go of a text selection outside the panel must not close it
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={cn(
          'w-full max-h-full flex flex-col bg-white rounded-[12px] shadow-xl border border-[#e4e7ec] overflow-hidden outline-none',
          'animate-in fade-in zoom-in-95 motion-reduce:zoom-in-100 duration-150',
          SIZES[size]
        )}
      >
        <header className="shrink-0 flex items-center justify-between gap-3 px-6 py-3.5 border-b border-[#edf0f3] bg-[#fafbfc]">
          <div className="flex items-center gap-2.5 min-w-0">
            {icon}
            <div className="min-w-0">
              <h2 id={titleId} className="text-[15px] font-semibold text-[#1c1d1f] tracking-tight truncate">
                {title}
              </h2>
              {subtitle && <p className="text-[11px] text-slate-600">{subtitle}</p>}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {actions}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="w-7 h-7 rounded-[10px] flex items-center justify-center text-slate-600 hover:text-[#1c1d1f] hover:bg-[#edf0f3] transition-colors cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>
        </header>
        {children}
      </div>
    </div>
  )
}

/** Dialogs can stack (the palette over a form); only the last one mounted reacts to keys */
function isTopDialog(panel: HTMLElement): boolean {
  const dialogs = document.querySelectorAll('[role="dialog"]')
  return dialogs[dialogs.length - 1] === panel
}

function keepFocusInside(panel: HTMLElement, e: KeyboardEvent) {
  const items = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)]
  const first = items[0]
  const last = items[items.length - 1]
  if (!first) return
  const active = document.activeElement
  const outside = !panel.contains(active) || active === panel
  if (e.shiftKey ? outside || active === first : outside || active === last) {
    e.preventDefault()
    ;(e.shiftKey ? last : first).focus()
  }
}
