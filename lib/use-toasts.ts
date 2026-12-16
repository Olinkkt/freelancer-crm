'use client'

import { useCallback, useRef, useState } from 'react'
import type { ToastHUDItem } from '@/components/ui/toast-hud'

/** Floating toasts: the last two, each gone after 2.5 s */
export function useToasts() {
  const [toasts, setToasts] = useState<ToastHUDItem[]>([])
  const toastCounterRef = useRef(0)

  // Mark as leaving so it can fade out, then drop it
  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.map((t) => (t.id === id ? { ...t, leaving: true } : t)))
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id))
    }, 150)
  }, [])

  const addToast = useCallback((message: string, shortcut?: string, type: ToastHUDItem['type'] = 'success') => {
    toastCounterRef.current += 1
    const rand = Math.random().toString(36).substring(2, 7)
    const id = `toast-${Date.now()}-${toastCounterRef.current}-${rand}`
    setToasts((prev) => [...prev.slice(-1), { id, message, shortcut, type }])
    setTimeout(() => dismissToast(id), 2500)
  }, [dismissToast])

  return { toasts, addToast, dismissToast }
}
