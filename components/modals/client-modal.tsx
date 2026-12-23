'use client'

import { useState, type FormEvent } from 'react'
import { UserPlus } from 'lucide-react'
import { Field, FormActions, FormError, INPUT, TEXTAREA } from '@/components/ui/form'
import { Modal } from '@/components/ui/modal'
import { Contact } from '@/lib/crm-types'
import { changedFields, useFormSave } from '@/lib/use-form-save'

interface ClientModalProps {
  /** The client being edited; without one the form adds a new client */
  client?: Contact
  onClose: () => void
  /** Both resolve to what went wrong, or null once saved */
  onAdd: (client: Omit<Contact, 'id'>) => Promise<string | null>
  onUpdate: (id: string, changes: Partial<Contact>) => Promise<string | null>
}

export function ClientModal({ client, onClose, onAdd, onUpdate }: ClientModalProps) {
  const [name, setName] = useState(client?.name ?? '')
  const [email, setEmail] = useState(client?.email ?? '')
  const [phone, setPhone] = useState(client?.phone ?? '')
  const [notes, setNotes] = useState(client?.notes ?? '')

  const { saving, error, submit, close } = useFormSave({ name, email, phone, notes }, onClose)

  const save = (e?: FormEvent) => {
    e?.preventDefault()
    if (!name.trim()) return

    const fields = {
      name: name.trim(),
      email: email.trim(),
      phone: phone.trim() || undefined,
      notes: notes.trim() || undefined,
    }
    submit(() =>
      client
        ? onUpdate(client.id, changedFields(client, fields))
        : onAdd({ ...fields, deals: 0, lastTouch: 'Today', color: 'blue' })
    )
  }

  return (
    <Modal title={client ? 'Edit client' : 'Add client'} onClose={close} onSubmit={save}>
      <form onSubmit={save} className="p-6 space-y-4 overflow-y-auto">
        <FormError>{error}</FormError>
        <Field label="Full name *">
          <input
            data-autofocus
            type="text"
            required
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Tomáš Dvořák"
            className={INPUT}
          />
        </Field>
        <Field label="Email">
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="tomas@studio.cz"
            className={INPUT}
          />
        </Field>
        <Field label="Phone">
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+420 777 000 000"
            className={INPUT}
          />
        </Field>
        <Field label="Notes">
          <textarea
            rows={3}
            maxLength={5000}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="How you met, preferences, anything worth remembering..."
            className={TEXTAREA}
          />
        </Field>
        <FormActions
          submitLabel={client ? 'Save changes' : 'Add client'}
          icon={client ? undefined : UserPlus}
          disabled={!name.trim()}
          loading={saving}
          onCancel={close}
        />
      </form>
    </Modal>
  )
}
