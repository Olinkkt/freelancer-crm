'use client'

import { useState } from 'react'
import { Plus } from 'lucide-react'
import { InvoiceModal } from '@/components/modals/invoice-modal'
import { formatMoney } from '@/lib/config'
import type { Deal, InvoiceMilestone, WorkspaceSettings } from '@/lib/crm-types'
import { formatDue } from '@/lib/due-date'
import { isInvoiceOverdue, type InvoiceChange } from '@/lib/invoices'

interface DealInvoicesProps {
  deal: Deal
  settings: WorkspaceSettings
  /** Resolves to what went wrong, or null once saved */
  onChange: (change: InvoiceChange) => Promise<string | null>
  onError: (message: string) => void
}

const paidOn = (invoice: InvoiceMilestone, locale: string) =>
  invoice.paidAt
    ? `Paid ${new Date(invoice.paidAt).toLocaleDateString(locale || undefined, { day: 'numeric', month: 'short' })}`
    : 'Paid'

/** The deal's payments: what is agreed, what was sent and what has been paid */
export function DealInvoices({ deal, settings, onChange, onError }: DealInvoicesProps) {
  const [open, setOpen] = useState<{ invoice?: InvoiceMilestone } | null>(null)
  const invoices = deal.invoices ?? []
  const paid = invoices.filter((i) => i.status === 'Paid').reduce((sum, i) => sum + i.amount, 0)

  const markPaid = async (invoice: InvoiceMilestone) => {
    const problem = await onChange({ type: 'edit', id: invoice.id, fields: { status: 'Paid' } })
    if (problem) onError(problem)
  }

  return (
    <section className="panel" aria-label="Invoices">
      <p className="section-kicker">
        Invoices
        {/* Uppercase would turn "Kč" into "KČ" */}
        {invoices.length > 0 && (
          <span className="normal-case tracking-normal">
            {` · ${formatMoney(paid, settings)} of ${formatMoney(deal.rawAmount, settings)} paid`}
          </span>
        )}
      </p>
      {invoices.length === 0 && <p className="mt-1 text-[12px] text-slate-600">No invoices yet.</p>}
      <ul className="mt-1">
        {invoices.map((invoice) => {
          const overdue = isInvoiceOverdue(invoice)
          const isPaid = invoice.status === 'Paid'
          return (
            <li key={invoice.id} className="flex items-center gap-3 py-1.5 text-[13px]">
              <button
                type="button"
                className="min-w-0 flex-1 text-left cursor-pointer hover:text-[#266df0]"
                aria-label={`Edit invoice ${invoice.label}`}
                onClick={() => setOpen({ invoice })}
              >
                <span className="block truncate font-medium">{invoice.label}</span>
                <span className={`block text-[11px] ${overdue ? 'text-[#d92d20] font-semibold' : 'text-slate-600'}`}>
                  {isPaid ? paidOn(invoice, settings.locale) : overdue ? 'Overdue' : invoice.status}
                  {!isPaid && invoice.dueDate && ` · due ${formatDue(invoice.dueDate)}`}
                </span>
              </button>
              <span className="tabular-nums whitespace-nowrap text-[#1c1d1f]">{formatMoney(invoice.amount, settings)}</span>
              {!isPaid && (
                <button type="button" className="task-edit-btn whitespace-nowrap" onClick={() => markPaid(invoice)}>
                  Mark paid
                </button>
              )}
            </li>
          )
        })}
      </ul>
      <button type="button" className="text-button mt-auto pt-3 self-start" onClick={() => setOpen({})}>
        <Plus size={13} /> Add invoice
      </button>
      {open && (
        <InvoiceModal
          invoice={open.invoice}
          deal={deal}
          settings={settings}
          onClose={() => setOpen(null)}
          onChange={onChange}
        />
      )}
    </section>
  )
}
