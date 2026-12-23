'use client'

import { useState } from 'react'
import { CirclePlus, Edit3, Mail, Search, Trash2, UserPlus, Users } from 'lucide-react'
import { RowActionMenu } from '@/components/ui/row-action-menu'
import { currentWork } from '@/lib/client-work'
import { formatMoney } from '@/lib/config'
import { Contact, Deal, OPEN_DEAL_STAGES, WorkspaceSettings } from '@/lib/crm-types'
import { pipelineAmount } from '@/lib/pipeline'
import { matchesSearch } from '@/lib/search'

interface RowActions {
  onPreviewClient: (client: Contact) => void
  onEditClient: (client: Contact) => void
  onCreateDeal: (client: Contact) => void
  onDeleteClient: (id: string, name: string) => void
}

interface ClientsViewProps extends RowActions {
  clients: Contact[]
  deals: Deal[]
  settings: WorkspaceSettings
  onAddClient: () => void
}

export function ClientsView({
  clients,
  deals,
  settings,
  onAddClient,
  ...rowActions
}: ClientsViewProps) {
  const [search, setSearch] = useState('')
  const openDeals = deals.filter((d) => OPEN_DEAL_STAGES.includes(d.stage))
  const clientsInPipeline = new Set(openDeals.map((d) => d.contactId).filter(Boolean)).size
  const visible = clients.filter((c) => matchesSearch(search, [c.name, c.phone, c.email]))

  return (
    <>
      <section className="page-heading">
        <div>
          <h1>Clients</h1>
          <p className="subcopy">Everyone you work with. Click a client to see their details and current work.</p>
        </div>
        <button type="button" className="primary-button" onClick={onAddClient}>
          <CirclePlus size={17} />
          <span>Add client</span>
        </button>
      </section>

      <section className="company-summary">
        <div>
          <span className="metric-label">Total clients</span>
          <strong>{clients.length}</strong>
          <small>People you work with</small>
        </div>
        <div>
          <span className="metric-label">In pipeline</span>
          <strong>{clientsInPipeline}</strong>
          <small>Clients with an open deal</small>
        </div>
        <div>
          <span className="metric-label">Open deals</span>
          <strong>{openDeals.length}</strong>
          <small>{formatMoney(pipelineAmount(openDeals), settings)} in pipeline</small>
        </div>
      </section>

      <section className="panel companies-panel">
        <div className="company-toolbar">
          <div>
            <p className="section-kicker">People directory</p>
            <h2>All clients</h2>
          </div>
          <div className="company-tools">
            <label className="search-field">
              <Search size={15} />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search clients" />
            </label>
          </div>
        </div>

        <div className="deals-list clients-list">
          <div className="deals-list-head">
            <span>Client</span>
            <span>Phone</span>
            <span>Current work</span>
            <span>Email</span>
            <span />
          </div>
          {clients.length === 0 ? (
            <div className="py-12 px-4 text-center">
              <div className="w-10 h-10 rounded-full bg-[#f4f5f6] text-slate-600 flex items-center justify-center mx-auto mb-2.5">
                <Users size={18} />
              </div>
              <h3 className="text-[13px] font-semibold text-[#1c1d1f] mb-1">No clients yet</h3>
              <p className="text-[11px] text-slate-600 mb-3">Add the people you work for.</p>
              <button
                type="button"
                onClick={onAddClient}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#232529] hover:bg-[#101113] text-white text-[11px] font-medium rounded-[8px] transition-colors cursor-pointer"
              >
                <UserPlus size={13} />
                <span>Add client</span>
              </button>
            </div>
          ) : visible.length === 0 ? (
            <div className="deals-list-empty">No clients matching &ldquo;{search}&rdquo;</div>
          ) : (
            visible.map((client) => (
              <ClientRow key={client.id} client={client} work={currentWork(deals, client.id)} {...rowActions} />
            ))
          )}
        </div>
      </section>
    </>
  )
}

const NONE = <span className="text-slate-600 text-[11px]">—</span>

function ClientRow({
  client,
  work,
  onPreviewClient,
  onEditClient,
  onCreateDeal,
  onDeleteClient,
}: RowActions & { client: Contact; work: Deal[] }) {
  return (
    <div
      className="deals-list-row"
      data-nav-row
      role="button"
      tabIndex={0}
      aria-label={`View ${client.name}`}
      onClick={() => onPreviewClient(client)}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onPreviewClient(client)
        }
      }}
    >
      <div className="company-name min-w-0">
        <span className={`company-avatar shrink-0 ${client.color}`}>{client.name.charAt(0)}</span>
        <strong className="truncate block" title={client.name}>
          {client.name}
        </strong>
      </div>
      <div className="company-contact">
        {client.phone ? (
          <a href={`tel:${client.phone}`} onClick={(e) => e.stopPropagation()} className="cell-num hover:underline">
            {client.phone}
          </a>
        ) : (
          NONE
        )}
      </div>
      {work[0] ? (
        <span className="flex gap-1.5 min-w-0" title={work.map((d) => `${d.title} · ${d.stage}`).join('\n')}>
          <span className="truncate">
            {work[0].title} · {work[0].stage}
          </span>
          {work.length > 1 && <span className="text-slate-600 shrink-0">+{work.length - 1}</span>}
        </span>
      ) : (
        NONE
      )}
      <div className="truncate">
        {client.email ? (
          <a
            href={`mailto:${client.email}`}
            onClick={(e) => e.stopPropagation()}
            className="hover:underline truncate block"
            title={client.email}
          >
            {client.email}
          </a>
        ) : (
          NONE
        )}
      </div>
      <div className="flex justify-end" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
        <RowActionMenu
          triggerLabel={`More options for ${client.name}`}
          items={[
            { label: 'Edit client', icon: Edit3, onClick: () => onEditClient(client) },
            ...(client.email
              ? [{ label: 'Send email', icon: Mail, onClick: () => window.location.assign(`mailto:${client.email}`) }]
              : []),
            { label: 'Create deal for client', icon: CirclePlus, onClick: () => onCreateDeal(client) },
            {
              label: 'Delete client',
              icon: Trash2,
              destructive: true,
              divider: true,
              onClick: () => {
                if (window.confirm(`Delete client "${client.name}"?`)) onDeleteClient(client.id, client.name)
              },
            },
          ]}
        />
      </div>
    </div>
  )
}
