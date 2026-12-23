import type { ReactNode } from 'react'
import type { ApiScope } from '@/lib/db/api-tokens'

/** Building blocks shared by the settings tabs */

export const CARD = 'bg-white border border-[#e4e7ec] rounded-xl shadow-[rgba(28,40,64,0.04)_0px_2px_4px_-1px]'

export function SettingsHeader({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-4 border-b border-[#e4e7ec]">
      <div>
        <h3 className="text-[16px] font-semibold text-[#1c1d1f] tracking-tight">{title}</h3>
        <p className="text-[13px] text-slate-600 mt-0.5">{children}</p>
      </div>
      {action}
    </div>
  )
}

/** Name and explanation on the left, the setting itself on the right */
export function SettingsSection({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start pb-8 border-b border-[#e4e7ec] last:border-b-0 last:pb-0">
      <div className="md:col-span-4">
        <h3 className="text-[15px] font-semibold text-[#1c1d1f] tracking-tight">{title}</h3>
        <p className="text-[13px] text-slate-600 mt-1 leading-relaxed">{description}</p>
      </div>
      <div className="md:col-span-8">{children}</div>
    </div>
  )
}

/** One line in a card: what it is, and a button or value on the right */
export function SettingsRow({
  icon,
  title,
  description,
  children,
}: {
  icon?: ReactNode
  title: ReactNode
  description?: ReactNode
  children?: ReactNode
}) {
  return (
    <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="flex items-center gap-3.5 min-w-0">
        {icon}
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-[14px] font-medium text-[#1c1d1f]">{title}</div>
          {description && <div className="text-[12px] text-slate-600 mt-0.5">{description}</div>}
        </div>
      </div>
      {children && <div className="flex items-center gap-2 shrink-0">{children}</div>}
    </div>
  )
}

export function ScopeBadge({ scopes }: { scopes: ApiScope[] }) {
  const canWrite = scopes.includes('write')
  return (
    <span
      className={`text-[11px] font-normal px-1.5 py-0.5 rounded border shrink-0 ${
        canWrite ? 'text-[#266df0] border-[#d6e4fd] bg-[#f0f4fe]' : 'text-[#505967] border-[#e4e7ec] bg-[#f4f5f6]'
      }`}
    >
      {canWrite ? 'Read & write' : 'Read only'}
    </span>
  )
}

export function formatWhen(iso?: string | null, withTime = false): string {
  if (!iso) return 'never'
  return new Date(iso).toLocaleString(
    undefined,
    withTime
      ? { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }
      : { day: 'numeric', month: 'short', year: 'numeric' }
  )
}
