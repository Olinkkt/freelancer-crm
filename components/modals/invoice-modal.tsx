'use client'

import { useState, type FormEvent } from 'react'
import { Field, FormActions, FormError, INPUT } from '@/components/ui/form'
import { Modal } from '@/components/ui/modal'
import { formatMoney, moneyInputProblem, parseMoneyInput } from '@/lib/config'
import type { Deal, InvoiceMilestone, WorkspaceSettings } from '@/lib/crm-types'
import { normalizeDueDate } from '@/lib/due-date'
import { generateId } from '@/lib/id'
import type { InvoiceChange, InvoiceFields } from '@/lib/invoices'
import { changedFields, useFormSave } from '@/lib/use-form-save'

interface InvoiceModalProps {
  /** The invoice being edited; without one the form adds a new one */
  invoice?: InvoiceMilestone
  deal: Deal
  settings: WorkspaceSettings
  onClose: () => void
  /** Resolves to what went wrong, or null once saved */
  onChange: (change: InvoiceChange) => Promise<string | null>
}

const TYPES: InvoiceFields['type'][] = ['Deposit', 'Progress', 'Final']
const STATUSES: InvoiceFields['status'][] = ['Draft', 'Sent', 'Paid', 'Overdue']

export function InvoiceModal({ invoice, deal, settings, onClose, onChange }: InvoiceModalProps) {
  const invoices = deal.invoices ?? []
  const invoiced = invoices.reduce((sum, i) => sum + (i.id === invoice?.id ? 0 : i.amount), 0)
  const remaining = Math.max(0, deal.rawAmount - invoiced)

  const [type, setType] = useState<InvoiceFields['type']>(invoice?.type ?? (invoices.length === 0 ? 'Deposit' : 'Final'))
  const [label, setLabel] = useState(invoice?.label ?? type)
  const [amount, setAmount] = useState(() => (invoice ? formatMoney(invoice.amount, settings) : ''))
  const [status, setStatus] = useState<InvoiceFields['status']>(invoice?.status ?? 'Draft')
  const [dueDate, setDueDate] = useState(() => normalizeDueDate(invoice?.dueDate) ?? '')
  const { saving, error, setError, submit, close } = useFormSave({ type, label, amount, status, dueDate }, onClose)

  const amounts = [
    { label: '30%', value: deal.rawAmount * 0.3 },
    { label: '50%', value: deal.rawAmount * 0.5 },
    { label: 'The rest', value: remaining },
  ].filter((a) => a.value > 0)

  const save = (e?: FormEvent) => {
    e?.preventDefault()
    const problem = moneyInputProblem(amount)
    if (problem) return setError(problem)
    const fields: InvoiceFields = {
      type,
      label: label.trim() || type,
      amount: parseMoneyInput(amount),
      status,
      dueDate: dueDate || undefined,
    }
    if (!fields.amount) return setError('Enter an amount.')
    submit(() =>
      onChange(
        invoice
          ? { type: 'edit', id: invoice.id, fields: changedFields(invoice, fields) }
          : { type: 'add', id: generateId('inv'), fields }
      )
    )
  }

  return (
    <Modal title={invoice ? 'Edit invoice' : 'Add invoice'} onClose={close} onSubmit={save}>
      <form onSubmit={save} className="p-6 space-y-4 overflow-y-auto">
        <FormError>{error}</FormError>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Type">
            <select
              value={type}
              onChange={(e) => {
                const next = e.target.value as InvoiceFields['type']
                // The label follows the type until it is given its own text
                if (label === type) setLabel(next)
                setType(next)
              }}
              className={INPUT}
            >
              {TYPES.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </Field>
          <Field label="Status">
            <select value={status} onChange={(e) => setStatus(e.target.value as InvoiceFields['status'])} className={INPUT}>
              {STATUSES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </Field>
        </div>
        <Field label="Label">
          <input type="text" maxLength={200} value={label} onChange={(e) => setLabel(e.target.value)} className={INPUT} />
        </Field>
        <div>
          <Field label={<>Amount (<span className="normal-case">{settings.currencySymbol.trim()}</span>) *</>}>
            <input
              data-autofocus
              type="text"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className={`${INPUT} tabular-nums`}
            />
          </Field>
          {amounts.length > 0 && (
            <div className="flex gap-3 pt-1.5 text-[11px]">
              {amounts.map((a) => (
                <button
                  key={a.label}
                  type="button"
                  className="text-slate-600 hover:text-[#1c1d1f] cursor-pointer"
                  onClick={() => setAmount(formatMoney(parseMoneyInput(a.value), settings))}
                >
                  {a.label}
                </button>
              ))}
            </div>
          )}
        </div>
        <Field label="Due date">
          <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className={INPUT} />
        </Field>
        <div className="flex items-end justify-between">
          {invoice ? (
            <button
              type="button"
              disabled={saving}
              className="py-2 text-[12px] font-medium text-[#d92d20] cursor-pointer"
              onClick={() => {
                if (window.confirm(`Delete invoice "${invoice.label}"?`)) submit(() => onChange({ type: 'delete', id: invoice.id }))
              }}
            >
              Delete
            </button>
          ) : (
            <span />
          )}
          <FormActions submitLabel={invoice ? 'Save changes' : 'Add invoice'} loading={saving} onCancel={close} />
        </div>
      </form>
    </Modal>
  )
}
