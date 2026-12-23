import { formatMoney } from '@/lib/config'
import type { Deal, InvoiceMilestone } from '@/lib/crm-types'
import { daysUntil } from '@/lib/due-date'

type Money = Parameters<typeof formatMoney>[1]

export interface InvoiceFields {
  type: InvoiceMilestone['type']
  label: string
  amount: number
  status: InvoiceMilestone['status']
  dueDate?: string
  paymentLink?: string
}

/** One change to a deal's invoices, sent instead of the whole list (see TaskChange) */
export type InvoiceChange =
  | { type: 'add'; id: string; fields: InvoiceFields }
  | { type: 'edit'; id: string; fields: Partial<InvoiceFields> }
  | { type: 'delete'; id: string }

const share = (amount: number, total: number) => (total > 0 ? Math.min(100, Math.round((amount / total) * 100)) : 0)

export function newInvoice(id: string, fields: InvoiceFields, deal: Pick<Deal, 'rawAmount'>, settings: Money): InvoiceMilestone {
  return {
    ...fields,
    id,
    formattedAmount: formatMoney(fields.amount, settings),
    percentage: share(fields.amount, deal.rawAmount),
    paidAt: fields.status === 'Paid' ? new Date().toISOString() : undefined,
  }
}

/** Only the given fields change; the paid date, share and formatted amount follow from them */
export function editInvoice(
  invoice: InvoiceMilestone,
  fields: Partial<InvoiceFields>,
  deal: Pick<Deal, 'rawAmount'>,
  settings: Money
): InvoiceMilestone {
  const edited = { ...invoice, ...fields }
  if (fields.status !== undefined && fields.status !== invoice.status) {
    edited.paidAt = fields.status === 'Paid' ? new Date().toISOString() : undefined
  }
  if (fields.amount !== undefined) {
    edited.formattedAmount = formatMoney(fields.amount, settings)
    if (deal.rawAmount > 0) edited.percentage = share(fields.amount, deal.rawAmount)
  }
  return edited
}

export function applyInvoiceChange(
  invoices: InvoiceMilestone[],
  change: InvoiceChange,
  deal: Pick<Deal, 'rawAmount'>,
  settings: Money
): InvoiceMilestone[] {
  switch (change.type) {
    case 'add':
      return [...invoices, newInvoice(change.id, change.fields, deal, settings)]
    case 'edit':
      return invoices.map((i) => (i.id === change.id ? editInvoice(i, change.fields, deal, settings) : i))
    case 'delete':
      return invoices.filter((i) => i.id !== change.id)
  }
}

/** Marked overdue, or sent and past its due date */
export function isInvoiceOverdue(invoice: InvoiceMilestone, now = new Date()): boolean {
  if (invoice.status === 'Overdue') return true
  const days = daysUntil(invoice.dueDate, now)
  return invoice.status === 'Sent' && days !== null && days < 0
}
