'use client'

import { AlertCircle, CheckCircle2, X } from 'lucide-react'
import type { Toast } from '@/lib/use-toasts'

interface ToastHUDProps {
  toasts: Toast[]
  onDismiss: (id: number) => void
}

export function ToastHUD({ toasts, onDismiss }: ToastHUDProps) {
  return (
    <div
      role="status"
      className="fixed bottom-[84px] min-[761px]:bottom-6 right-6 z-[100] flex flex-col gap-2 pointer-events-none max-w-full px-4 sm:px-0"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`pointer-events-auto flex items-center justify-between gap-2.5 px-3.5 py-2.5 bg-[#232529] text-white rounded-[12px] shadow-[0_12px_30px_rgba(0,0,0,0.18)] border border-[#343840] text-[12px] font-medium max-w-sm sm:max-w-md w-full animate-in slide-in-from-bottom-2 motion-reduce:slide-in-from-bottom-0 fade-in duration-150 transition-[opacity,translate] ease-[cubic-bezier(0.23,1,0.32,1)] ${
            toast.leaving ? 'opacity-0 translate-y-2 motion-reduce:translate-y-0' : ''
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            {toast.type === 'warning' ? (
              <AlertCircle size={15} className="text-[#d99b38] shrink-0" />
            ) : (
              <CheckCircle2 size={15} className="text-[#266df0] shrink-0" />
            )}
            <span className="flex-1 min-w-0 line-clamp-3 break-words">{toast.message}</span>
            {toast.tag && (
              <span className="shrink-0 px-1.5 py-0.5 text-[11px] font-mono font-semibold bg-[#2e3238] text-[#bad0fa] rounded-[5px] border border-[#444a53]">
                {toast.tag}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => onDismiss(toast.id)}
            className="text-slate-700 hover:text-white transition-colors ml-1 p-0.5 rounded cursor-pointer shrink-0"
            aria-label="Dismiss"
          >
            <X size={13} />
          </button>
        </div>
      ))}
    </div>
  )
}
