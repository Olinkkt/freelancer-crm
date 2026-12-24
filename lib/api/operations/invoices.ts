import { z } from 'zod'
import { type InvoiceMilestone } from '@/lib/crm-types'
import { editInvoice, newInvoice } from '@/lib/invoices'
import { generateId } from '@/lib/id'
import { defineOperation } from '../registry'
import { DealSchema, DueDateInput, InvoiceOutSchema } from '../schemas'
import { moneySettings, parseDue, mutateDeal, findInvoice, DealId } from './helpers'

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
      const amount = input.amount ?? Math.round((d.rawAmount || 0) * (input.percentage ?? 0)) / 100
      const fields = {
        type: input.type,
        label: input.label ?? input.type,
        amount,
        status: input.status,
        dueDate: parseDue(input.dueDate, ctx.today, 'dueDate'),
        paymentLink: input.paymentLink,
      }
      invoice = newInvoice(generateId('inv'), fields, d, settings)
      if (input.percentage !== undefined) invoice.percentage = input.percentage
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
      const current = findInvoice(d, input.invoiceId)
      const { status, amount, label } = input
      updated = editInvoice(
        current,
        {
          ...(status !== undefined && { status }),
          ...(amount !== undefined && { amount }),
          ...(label !== undefined && { label }),
          ...(input.dueDate !== undefined && { dueDate: parseDue(input.dueDate, ctx.today, 'dueDate') }),
          ...(input.paymentLink !== undefined && { paymentLink: input.paymentLink ?? undefined }),
        },
        d,
        settings
      )
      d.invoices = d.invoices!.map((i) => (i === current ? updated! : i))
      return d
    })
    return { invoice: updated!, deal }
  },
})
