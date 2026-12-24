'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, Clock, Edit3, FileText, Plus } from 'lucide-react'
import {
  Deal,
  DealStage,
  DEAL_STAGES,
  DEAL_STAGE_HINTS,
  OPEN_DEAL_STAGES,
  PM_STAGES,
  WorkspaceSettings,
  isPmStage,
  nextActionLabel,
  nextDealStage,
} from '@/lib/crm-types'
import { Markdown } from '@/components/notes/markdown'
import { ClientMaterials } from '@/components/deals/client-materials'
import { DealBoard } from '@/components/deals/deal-board'
import { DealInvoices } from '@/components/deals/deal-invoices'
import { formatDealValue } from '@/lib/config'
import { formatDue, isOverdue } from '@/lib/due-date'
import type { InvoiceChange } from '@/lib/invoices'
import type { TaskChange } from '@/lib/tasks'

interface DealDetailProps {
  deal: Deal
  settings: WorkspaceSettings
  onBack: () => void
  onEdit: (deal: Deal) => void
  onOpenNotes: (deal: Deal) => void
  onMoveStage: (dealId: string, stage: DealStage) => void
  /** Resolves to whether it was saved */
  onTaskChange: (dealId: string, change: TaskChange) => Promise<boolean>
  /** Resolves to what went wrong, or null once saved */
  onInvoiceChange: (dealId: string, change: InvoiceChange) => Promise<string | null>
  onError: (message: string) => void
}

function waitingSinceLabel(iso: string, locale?: string): string {
  const since = new Date(iso)
  if (Number.isNaN(since.getTime())) return ''
  const date = since.toLocaleDateString(locale || undefined, { day: 'numeric', month: 'short' })
  const time = since.toLocaleTimeString(locale || undefined, { hour: '2-digit', minute: '2-digit' })
  return `Since ${date} · ${time}`
}

/** One deal: stage, next action and notes, then the project: materials, invoices and the task board. */
export function DealDetail({
  deal,
  settings,
  onBack,
  onEdit,
  onOpenNotes,
  onMoveStage,
  onTaskChange,
  onInvoiceChange,
  onError,
}: DealDetailProps) {
  const next = nextDealStage(deal.stage)
  const inPm = isPmStage(deal.stage)
  const items = deal.deliverables ?? []
  const materials = items.filter((i) => i.section === 'podklady')
  const showProject = inPm || materials.length > 0 || !!deal.invoices?.length

  return (
    <>
      <section className="page-heading">
        <div className="min-w-0">
          <button type="button" className="text-button mb-2" onClick={onBack}>
            <ArrowLeft size={14} /> Back
          </button>
          <h1 className="truncate" title={deal.title}>
            {deal.title}
          </h1>
          <p className="subcopy">
            {deal.contactName} · <span className="tabular-nums">{formatDealValue(deal.rawAmount || deal.value, settings)}</span>
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {next && (
            <button
              type="button"
              className="primary-button"
              onClick={() => onMoveStage(deal.id, next)}
              title={DEAL_STAGE_HINTS[next]}
            >
              {next === 'Completed' ? <Check size={15} /> : <ArrowRight size={15} />}
              <span>{next === 'Completed' ? 'Complete project' : `Move to ${next}`}</span>
            </button>
          )}
        </div>
      </section>

      {/* Stage track: CRM, then PM. Click any stage to move there. */}
      <section className="panel mb-3.5" aria-label="Stage">
        <div className="panel-heading">
          <div>
            <p className="section-kicker">{inPm ? 'Project (PM)' : 'Sales (CRM)'}</p>
            <h2>{deal.stage}</h2>
            <p className="mt-1 text-[12px] text-slate-600">{DEAL_STAGE_HINTS[deal.stage]}</p>
          </div>
          {inPm && <ProjectDates deal={deal} onEdit={() => onEdit(deal)} />}
        </div>
        <div className="deal-stage-steps mt-4">
          {inPm && <CrmStagePicker stage={deal.stage} onPick={(st) => onMoveStage(deal.id, st)} />}
          {(inPm ? PM_STAGES : DEAL_STAGES).map((s) => (
            <button
              key={s}
              type="button"
              title={DEAL_STAGE_HINTS[s]}
              aria-pressed={deal.stage === s}
              className={`deal-stage-step ${deal.stage === s ? 'current' : ''}`}
              onClick={() => deal.stage !== s && onMoveStage(deal.id, s)}
            >
              {s}
            </button>
          ))}
        </div>
      </section>

      <div className="deal-detail-grid">
        {/* Next action (GTD) */}
        <section className="panel">
          <p className="section-kicker">Next action</p>
          {nextActionLabel(deal) ? (
            <>
              <h2 className="text-[22px] leading-snug font-semibold text-[#1c1d1f] mt-1">{nextActionLabel(deal)}</h2>
              {deal.nextDueDate && !deal.waiting && (
                <p
                  className={`mt-1 flex items-center gap-1 text-[12px] ${
                    isOverdue(deal.nextDueDate) ? 'text-[#d92d20] font-semibold' : 'text-slate-600'
                  }`}
                >
                  <Clock size={12} /> {formatDue(deal.nextDueDate)}
                </p>
              )}
            </>
          ) : deal.stage === 'Completed' ? (
            <p className="mt-1 text-[12px] text-slate-600">Nothing left to do.</p>
          ) : (
            <p className="mt-1 text-[12px] text-[#b54708]">No next action. Every deal needs one.</p>
          )}
          {deal.waiting && deal.waitingSince && (
            <p className="mt-1 flex items-center gap-1 text-[12px] text-slate-600">
              <Clock size={12} /> {waitingSinceLabel(deal.waitingSince, settings.locale)}
            </p>
          )}
          <button type="button" className="text-button mt-auto pt-3 self-start" onClick={() => onEdit(deal)}>
            <Edit3 size={13} /> Change
          </button>
        </section>

        {/* Notes */}
        <section className="panel">
          <p className="section-kicker">Notes</p>
          {deal.notes?.trim() ? (
            <div className="notes-md notes-md-preview mt-1 text-[12px] text-[#505967] max-h-[96px] overflow-hidden">
              <Markdown source={deal.notes.trim()} />
            </div>
          ) : (
            <p className="mt-1 text-[12px] text-slate-600">No notes yet.</p>
          )}
          <button type="button" className="text-button mt-auto pt-3 self-start" onClick={() => onOpenNotes(deal)}>
            <FileText size={13} /> Open notes
          </button>
        </section>
      </div>

      {showProject && (
        <div className="deal-detail-grid mt-3.5">
          <ClientMaterials items={materials} onChange={(change) => onTaskChange(deal.id, change)} />
          <DealInvoices
            deal={deal}
            settings={settings}
            onChange={(change) => onInvoiceChange(deal.id, change)}
            onError={onError}
          />
        </div>
      )}

      <DealBoard
        items={items.filter((i) => i.section !== 'podklady')}
        onChange={(change) => onTaskChange(deal.id, change)}
      />
    </>
  )
}

function ProjectDates({ deal, onEdit }: { deal: Deal; onEdit: () => void }) {
  const late = deal.stage !== 'Completed' && isOverdue(deal.endDate)
  return (
    <button type="button" className="text-right text-[12px] text-slate-600 hover:text-[#1c1d1f] cursor-pointer" onClick={onEdit}>
      {deal.startDate && <span className="block">Started {formatDue(deal.startDate).replace(/ overdue$/, ' ago')}</span>}
      {deal.endDate ? (
        <span className={`block ${late ? 'text-[#d92d20] font-semibold' : ''}`}>Deadline {formatDue(deal.endDate)}</span>
      ) : (
        <span className="block">Set a deadline</span>
      )}
    </button>
  )
}

/** "+" pill holding the sales stages, for the rare step back from a signed project */
function CrmStagePicker({ stage, onPick }: { stage: DealStage; onPick: (stage: DealStage) => void }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', close)
    window.addEventListener('keydown', esc, true)
    return () => {
      document.removeEventListener('mousedown', close)
      window.removeEventListener('keydown', esc, true)
    }
  }, [open])

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        title="Sales (CRM) stages"
        className="deal-stage-step"
        onClick={() => setOpen((v) => !v)}
      >
        <Plus size={12} className="inline align-[-1px]" aria-label="CRM stages" />
      </button>
      {open && (
        <div role="menu" className="deal-stage-menu">
          <p className="deal-stage-group-label px-2.5 pt-1 pb-1.5">SALES (CRM)</p>
          {OPEN_DEAL_STAGES.map((s) => (
            <button
              key={s}
              type="button"
              role="menuitemradio"
              aria-checked={stage === s}
              className={stage === s ? 'active' : ''}
              onClick={() => {
                setOpen(false)
                if (stage !== s) onPick(s)
              }}
            >
              <span>{s}</span>
              <small>{DEAL_STAGE_HINTS[s]}</small>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
