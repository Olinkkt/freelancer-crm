'use client'

import { useCallback, useRef, useState } from 'react'

export interface Toast {
  id: number
  message: string
  /** Small label on the right */
  tag?: string
  type: 'success' | 'warning'
  leaving?: boolean
}

export type AddToast = (message: string, tag?: string, type?: Toast['type']) => void

const VISIBLE = 2
/** Problems stay longer: they need reading */
const SHOWN_MS = { success: 2500, warning: 6000 }

/** Floating toasts: the last two, each gone after a few seconds */
export function useToasts() {
  const [toasts, setToasts] = useState<Toast[]>([])
  const nextId = useRef(0)

  // Mark as leaving so it can fade out, then drop it
  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.map((t) => (t.id === id ? { ...t, leaving: true } : t)))
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 150)
  }, [])

  const addToast: AddToast = useCallback(
    (message, tag, type = 'success') => {
      const id = nextId.current++
      setToasts((prev) => [...prev.slice(1 - VISIBLE), { id, message, tag, type }])
      setTimeout(() => dismissToast(id), SHOWN_MS[type])
    },
    [dismissToast]
  )

  return { toasts, addToast, dismissToast }
}
