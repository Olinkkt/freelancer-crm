import type { ReactNode } from 'react'
import { AlertCircle, Loader2, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

/** Text inputs, selects and textareas in modals */
export const INPUT =
  'w-full h-10 px-3 bg-white border border-[#e4e7ec] rounded-[10px] text-base sm:text-[13px] text-[#1c1d1f] placeholder:text-slate-700 focus:outline-none focus:border-[#266df0] focus:ring-2 focus:ring-[#266df0]/15 transition-[border-color,box-shadow]'

export const TEXTAREA = cn(INPUT, 'h-auto p-3 resize-none')

interface FieldProps {
  label: ReactNode
  hint?: ReactNode
  /** Id of the control. Without it the label wraps the control, which is enough for a plain input. */
  htmlFor?: string
  children: ReactNode
}

export function Field({ label, hint, htmlFor, children }: FieldProps) {
  const text = 'block text-[11px] font-bold uppercase tracking-wider text-[#505967] mb-1.5'
  const below = hint && <span className="block text-[11px] text-slate-600 mt-1">{hint}</span>
  if (htmlFor) {
    return (
      <div className="min-w-0">
        <label htmlFor={htmlFor} className={text}>
          {label}
        </label>
        {children}
        {below}
      </div>
    )
  }
  return (
    <label className="block min-w-0">
      <span className={text}>{label}</span>
      {children}
      {below}
    </label>
  )
}

export function FormError({ children }: { children: ReactNode }) {
  if (!children) return null
  return (
    <div role="alert" className="flex items-center gap-2 p-3 rounded-[8px] bg-[#fdeceb] text-[#d92d20] text-[12px]">
      <AlertCircle size={14} className="shrink-0" />
      <span>{children}</span>
    </div>
  )
}

interface FormActionsProps {
  submitLabel: string
  icon?: LucideIcon
  disabled?: boolean
  loading?: boolean
  onCancel: () => void
}

/** Cancel + submit, at the bottom right of a modal form */
export function FormActions({ submitLabel, icon: Icon, disabled, loading, onCancel }: FormActionsProps) {
  return (
    <div className="pt-2 flex items-center justify-end gap-2">
      <button
        type="button"
        onClick={onCancel}
        className="px-3.5 py-2 text-[12px] font-medium text-slate-600 hover:text-[#1c1d1f] rounded-[10px] cursor-pointer"
      >
        Cancel
      </button>
      <button
        type="submit"
        disabled={disabled || loading}
        className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#232529] hover:bg-[#101113] text-white text-[12px] font-medium rounded-[10px] shadow-xs transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
      >
        {loading ? <Loader2 size={15} className="animate-spin" /> : Icon && <Icon size={15} />}
        <span>{submitLabel}</span>
      </button>
    </div>
  )
}
