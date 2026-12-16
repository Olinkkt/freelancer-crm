import { z } from 'zod'
import { type InvoiceMilestone } from '@/lib/crm-types'
import { formatMoney } from '@/lib/config'
import { defineOperation } from '../registry'
import { DealSchema, DueDateInput, InvoiceOutSchema } from '../schemas'
import { newId, moneySettings, parseDue, mutateDeal, findInvoice, DealId } from './helpers'

export const addInvoice = defineOperation({
  name: 'add_invoice',
  title: 'Add an invoice milestone',
  description:
    'Add an invoice milestone to a deal (deposit, progress or final payment). Pass amount, or percentage of the deal value. Status starts as Draft.',
  scope: 'write',
  http: { method: 'POST', path: '/deals/{id}/invoices', status: 201 },
  input: z
    .object({
      id: DealId,
      type: z.enum(['Deposit', 'Progress', 'Final']),
      label: z.string().trim().min(1).max(200).optional().describe('Defaults to the type, e.g. "Deposit"'),
      amount: z.number().min(0).optional().describe('Amount in the workspace currency'),
      percentage: z.number().min(0).max(100).optional().describe('Share of the deal value, 0-100'),
      status: z.enum(['Draft', 'Sent', 'Paid', 'Overdue']).optional().default('Draft'),
      dueDate: DueDateInput.optional(),
      paymentLink: z.string().url().optional(),
    })
    .refine((i) => i.amount !== undefined || i.percentage !== undefined, {
      message: 'Pass amount or percentage',
      path: ['amount'],
    }),
  output: z.object({ invoice: InvoiceOutSchema, deal: DealSchema }),
  example: { id: 'deal-123', type: 'Deposit', percentage: 50, dueDate: 'in 7 days' },
  async handler(input, ctx) {
    const settings = await moneySettings()
    let invoice: InvoiceMilestone | undefined
    const deal = await mutateDeal(ctx, input.id, (d) => {
      const total = d.rawAmount || 0
      const amount = input.amount ?? Math.round((total * (input.percentage ?? 0)) / 100)
      const percentage = input.percentage ?? (total > 0 ? Math.round((amount / total) * 100) : 0)
      invoice = {
        id: newId('inv'),
        type: input.type,
        label: input.label ?? input.type,
        amount,
        formattedAmount: formatMoney(amount, settings),
        percentage: Math.min(percentage, 100),
        status: input.status,
        dueDate: parseDue(input.dueDate, 'dueDate'),
        paidAt: input.status === 'Paid' ? new Date().toISOString() : undefined,
        paymentLink: input.paymentLink,
      }
      d.invoices = [...(d.invoices ?? []), invoice]
      return d
    })
    return { invoice: invoice!, deal }
  },
})

export const updateInvoice = defineOperation({
  name: 'update_invoice',
  title: 'Update an invoice milestone',
  description: 'Change an invoice: mark it Sent, Paid or Overdue, change the amount or due date. Marking Paid records paidAt.',
  scope: 'write',
  idempotent: true,
  http: { method: 'PATCH', path: '/deals/{id}/invoices/{invoiceId}' },
  input: z.object({
    id: DealId,
    invoiceId: z.string().min(1),
    status: z.enum(['Draft', 'Sent', 'Paid', 'Overdue']).optional(),
    amount: z.number().min(0).optional(),
    label: z.string().trim().min(1).max(200).optional(),
    dueDate: DueDateInput.nullable().optional(),
    paymentLink: z.string().url().nullable().optional(),
  }),
  output: z.object({ invoice: InvoiceOutSchema, deal: DealSchema }),
  example: { id: 'deal-123', invoiceId: 'inv-789', status: 'Paid' },
  async handler(input, ctx) {
    const settings = await moneySettings()
    let updated: InvoiceMilestone | undefined
    const deal = await mutateDeal(ctx, input.id, (d) => {
      const inv = findInvoice(d, input.invoiceId)
      if (input.status !== undefined) {
        if (input.status === 'Paid' && inv.status !== 'Paid') inv.paidAt = new Date().toISOString()
        if (input.status !== 'Paid') inv.paidAt = undefined
        inv.status = input.status
      }
      if (input.amount !== undefined) {
        inv.amount = input.amount
        inv.formattedAmount = formatMoney(input.amount, settings)
        if (d.rawAmount > 0) inv.percentage = Math.min(100, Math.round((input.amount / d.rawAmount) * 100))
      }
      if (input.label !== undefined) inv.label = input.label
      if (input.dueDate !== undefined) inv.dueDate = parseDue(input.dueDate, 'dueDate')
      if (input.paymentLink !== undefined) inv.paymentLink = input.paymentLink ?? undefined
      updated = inv
      return d
    })
    return { invoice: updated!, deal }
  },
})

// -------------------------------------------------------------
// Clients
// -------------------------------------------------------------
