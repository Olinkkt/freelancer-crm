'use client'

import { useState, type FormEvent } from 'react'
import { CirclePlus } from 'lucide-react'
import { NextActionFields } from '@/components/deals/next-action-fields'
import { StageOptions } from '@/components/deals/stage-options'
import { Combobox } from '@/components/ui/combobox'
import { Field, FormActions, FormError, INPUT, TEXTAREA } from '@/components/ui/form'
import { Modal } from '@/components/ui/modal'
import { formatDealValue, formatMoney, moneyInputProblem, parseMoneyInput } from '@/lib/config'
import { Contact, Deal, DealStage, DEAL_STAGE_HINTS, WorkspaceSettings, isPmStage } from '@/lib/crm-types'
import { getDateString } from '@/lib/date-utils'
import { addDays, isUntouchedPreset, nextActionPresets, normalizeDueDate } from '@/lib/due-date'
import { changedFields, useFormSave } from '@/lib/use-form-save'

interface DealModalProps {
  /** The deal being edited; without one the form adds a new deal */
  deal?: Deal
  /** Prefills the client of a new deal */
  client?: Contact
  /** Existing clients; typing a new name creates a client on save */
  clients: Contact[]
  settings: WorkspaceSettings
  onClose: () => void
  /** Both resolve to what went wrong, or null once saved */
  onAdd: (deal: Omit<Deal, 'id'>) => Promise<string | null>
  onUpdate: (id: string, changes: Partial<Deal>, notesBase: string) => Promise<string | null>
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** Tells apart clients with the same name */
const clientDetail = (c: Contact) => c.email || c.phone || undefined

export function DealModal({ deal, client: initialClient, clients, settings, onClose, onAdd, onUpdate }: DealModalProps) {
  const [title, setTitle] = useState(deal?.title ?? '')
  const [client, setClient] = useState(deal?.contactName ?? initialClient?.name ?? '')
  // Which client is meant: two may share a name. Unset while the name is typed.
  const [clientId, setClientId] = useState(deal?.contactId ?? initialClient?.id)
  const [value, setValue] = useState(() => (deal ? formatDealValue(deal.rawAmount || deal.value, settings) : ''))
  const [initialValue] = useState(value)
  const [stage, setStage] = useState<DealStage>(deal?.stage ?? 'Lead')
  const [waiting, setWaiting] = useState(!!deal?.waiting)
  const [nextAction, setNextAction] = useState(() => {
    if (!deal) return nextActionPresets('Lead')[0]
    return deal.waiting ? '' : deal.next
  })
  const [dueDate, setDueDate] = useState(
    () => normalizeDueDate(deal?.nextDueDate) ?? getDateString(addDays(new Date(), 1))
  )
  const [notes, setNotes] = useState(deal?.notes ?? '')
  const [startDate, setStartDate] = useState(() => normalizeDueDate(deal?.startDate) ?? '')
  const [endDate, setEndDate] = useState(() => normalizeDueDate(deal?.endDate) ?? '')
  const { saving, error, setError, submit, close } = useFormSave(
    { title, client, clientId, value, stage, waiting, nextAction, dueDate, notes, startDate, endDate },
    onClose
  )

  const changeStage = (next: DealStage) => {
    setStage(next)
    if (!deal && isUntouchedPreset(nextAction)) setNextAction(nextActionPresets(next)[0] ?? '')
  }

  const namesakes = clients.filter((c) => sameName(c.name, client))
  const chosen = clients.find((c) => c.id === clientId)

  const save = (e?: FormEvent) => {
    e?.preventDefault()
    if (!title.trim() || !client.trim()) return
    const problem = value === initialValue ? null : moneyInputProblem(value)
    if (problem) return setError(problem)
    const hadNoAction = !!deal && !deal.waiting && !deal.next
    if (!waiting && !nextAction.trim() && stage !== 'Completed' && !hadNoAction) {
      return setError('What is the next action? If the client has to move first, tick "Waiting on client".')
    }
    if (startDate && endDate && endDate < startDate) return setError('The deadline is before the start date.')

    // The client picked, else the deal's own while the name is unchanged, else the only one
    // with that name; otherwise the server creates a client
    const ownId = deal && sameName(deal.contactName, client) ? deal.contactId : undefined
    const existing = clients.find((c) => c.id === (clientId ?? ownId)) ?? (namesakes.length === 1 ? namesakes[0] : undefined)
    if (!existing && namesakes.length > 1) {
      return setError(`You have ${namesakes.length} clients named "${client.trim()}". Pick the right one from the list.`)
    }
    // Untouched, the amount stays exactly as it is stored
    const rawAmount = deal && value === initialValue ? deal.rawAmount : parseMoneyInput(value)

    const fields: Omit<Deal, 'id'> = {
      title: title.trim(),
      contactId: existing?.id,
      contactName: existing?.name ?? client.trim(),
      contactEmail: existing?.email || undefined,
      value: deal && value === initialValue ? deal.value : formatMoney(rawAmount, settings),
      rawAmount,
      stage,
      next: waiting ? '' : nextAction.trim(),
      nextDueDate: waiting || !nextAction.trim() ? undefined : dueDate || undefined,
      waiting: waiting || undefined,
      // Signed deals (Closed and every PM stage after it) are green
      color: deal?.stage === stage ? deal.color : isPmStage(stage) ? 'green' : 'blue',
      notes: notes.trim(),
      startDate: startDate || undefined,
      endDate: endDate || undefined,
    }
    submit(() => (deal ? onUpdate(deal.id, changedFields(deal, fields), deal.notes ?? '') : onAdd(fields)))
  }

  return (
    <Modal title={deal ? 'Edit deal' : 'New deal'} size="lg" onClose={close} onSubmit={save}>
      <form onSubmit={save} className="p-6 space-y-4 overflow-y-auto">
        <FormError>{error}</FormError>
        <Field label="Title *">
          <input
            data-autofocus
            type="text"
            required
            maxLength={100}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Bakery website"
            className={INPUT}
          />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field
            label="Client *"
            htmlFor="deal-client"
            hint={namesakes.length > 1 && chosen ? clientDetail(chosen) : undefined}
          >
            <Combobox
              id="deal-client"
              value={client}
              selectedId={clientId}
              onChange={(name, picked) => {
                setClient(name)
                setClientId(picked?.id)
              }}
              options={clients.map((c) => ({ id: c.id, label: c.name, sublabel: clientDetail(c) }))}
              placeholder="Choose or add a client"
              required
              maxLength={100}
            />
          </Field>
          <Field label={<>Value (<span className="normal-case">{settings.currencySymbol.trim()}</span>)</>}>
            <input
              type="text"
              inputMode="decimal"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder={`e.g. ${formatMoney(25000, settings)}`}
              className={`${INPUT} tabular-nums`}
            />
          </Field>
        </div>

        <Field label="Stage" hint={DEAL_STAGE_HINTS[stage]}>
          <select value={stage} onChange={(e) => changeStage(e.target.value as DealStage)} className={INPUT}>
            <StageOptions />
          </select>
        </Field>

        <div className="p-3.5 bg-[#fafbfc] border border-[#e4e7ec] rounded-[12px] space-y-2">
          <div className="flex items-center justify-between text-[11px] text-[#505967]">
            <span className="font-bold uppercase tracking-wider">Next action</span>
            <label className="flex items-center gap-1.5 font-medium cursor-pointer">
              <input type="checkbox" checked={waiting} onChange={(e) => setWaiting(e.target.checked)} />
              Waiting on client
            </label>
          </div>
          {waiting ? (
            <p className="text-[13px] font-medium text-[#1c1d1f]">Waiting on client</p>
          ) : (
            <NextActionFields
              stage={stage}
              action={nextAction}
              dueDate={dueDate}
              onActionChange={setNextAction}
              onDueDateChange={setDueDate}
            />
          )}
        </div>

        {isPmStage(stage) && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Project start">
              <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className={INPUT} />
            </Field>
            <Field label="Deadline">
              <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className={INPUT} />
            </Field>
          </div>
        )}

        <Field label="Notes">
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Requirements, contacts, budget..."
            className={TEXTAREA}
          />
        </Field>

        <FormActions
          submitLabel={deal ? 'Save changes' : 'Add deal'}
          icon={deal ? undefined : CirclePlus}
          disabled={!title.trim() || !client.trim()}
          loading={saving}
          onCancel={close}
        />
      </form>
    </Modal>
  )
}
