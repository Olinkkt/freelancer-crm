'use client'

import type { ReactNode } from 'react'
import { Edit3 } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { Contact, Deal } from '@/lib/crm-types'

interface ClientPreviewModalProps {
  client: Contact
  /** The client's unfinished deals */
  work: Deal[]
  onClose: () => void
  onEdit: () => void
  onOpenDeal: (deal: Deal) => void
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-1 min-w-0">
      <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">{label}</div>
      <div className="text-[13px] text-[#1c1d1f]">{children || <span className="text-slate-600">—</span>}</div>
    </div>
  )
}

export function ClientPreviewModal({ client, work, onClose, onEdit, onOpenDeal }: ClientPreviewModalProps) {
  return (
    <Modal
      title={client.name}
      icon={<span className={`company-avatar shrink-0 ${client.color}`}>{client.name.charAt(0)}</span>}
      size="xl"
      onClose={onClose}
    >
      <div className="p-6 grid grid-cols-[3fr_2fr] gap-x-6 gap-y-4 overflow-y-auto">
        <Detail label="Email">
          {client.email && (
            <a href={`mailto:${client.email}`} className="text-[#266df0] hover:underline break-all">
              {client.email}
            </a>
          )}
        </Detail>
        <Detail label="Phone">
          {client.phone && (
            <a href={`tel:${client.phone}`} className="hover:underline">
              {client.phone}
            </a>
          )}
        </Detail>
        <Detail label="Current work">
          {work.length > 0 &&
            work.map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => onOpenDeal(d)}
                className="block cursor-pointer text-left text-[#266df0] hover:underline"
              >
                {d.title} · {d.stage}
              </button>
            ))}
        </Detail>
        <div className="col-span-2">
          <Detail label="Notes">{client.notes && <p className="whitespace-pre-wrap">{client.notes}</p>}</Detail>
        </div>
        <div className="col-span-2 flex justify-end">
          <button type="button" className="select-button" onClick={onEdit}>
            <Edit3 size={13} /> Edit
          </button>
        </div>
      </div>
    </Modal>
  )
}
