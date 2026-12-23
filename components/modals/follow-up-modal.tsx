'use client'

import { useState, type FormEvent } from 'react'
import { Field, FormActions, INPUT } from '@/components/ui/form'
import { Modal } from '@/components/ui/modal'
import { FollowUpItem } from '@/lib/crm-types'
import { followUpDue } from '@/lib/home/today'

interface FollowUpModalProps {
  followUp: FollowUpItem
  onClose: () => void
  onUpdate: (updated: FollowUpItem) => void
}

export function FollowUpModal({ followUp, onClose, onUpdate }: FollowUpModalProps) {
  const initialDue = followUpDue(followUp) ?? ''
  const [action, setAction] = useState(followUp.action)
  const [client, setClient] = useState(followUp.company)
  const [due, setDue] = useState(initialDue)

  const save = (e?: FormEvent) => {
    e?.preventDefault()
    if (!action.trim()) return
    onUpdate({
      ...followUp,
      action: action.trim(),
      company: client.trim() || 'Workspace',
      // A picked date replaces the free-text day and time older follow-ups carry
      ...(due !== initialDue && { day: 'Later', time: due }),
    })
    onClose()
  }

  return (
    <Modal title="Edit follow-up" onClose={onClose} onSubmit={save}>
      <form onSubmit={save} className="p-6 space-y-4 overflow-y-auto">
        <Field label="What to do *">
          <input
            data-autofocus
            type="text"
            required
            value={action}
            onChange={(e) => setAction(e.target.value)}
            placeholder="e.g. Send the contract draft"
            className={INPUT}
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Client">
            <input
              type="text"
              value={client}
              onChange={(e) => setClient(e.target.value)}
              placeholder="e.g. Tomáš Dvořák"
              className={INPUT}
            />
          </Field>
          <Field label="Due">
            <input type="date" value={due} onChange={(e) => setDue(e.target.value)} className={INPUT} />
          </Field>
        </div>
        <FormActions submitLabel="Save changes" disabled={!action.trim()} onCancel={onClose} />
      </form>
    </Modal>
  )
}
