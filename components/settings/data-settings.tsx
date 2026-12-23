'use client'

import { useState, type ChangeEvent } from 'react'
import { Download, Loader2, Upload } from 'lucide-react'
import { CARD, SettingsHeader, SettingsRow } from '@/components/settings/parts'
import { errorMessage } from '@/lib/action-result'
import { Contact, Deal, FollowUpItem } from '@/lib/crm-types'
import { exportContactsCSV, exportDealsCSV, exportFollowUpsCSV } from '@/lib/csv-export'
import type { AddToast } from '@/lib/use-toasts'

interface DataSettingsProps {
  currency: string
  deals: Deal[]
  contacts: Contact[]
  followUps: FollowUpItem[]
  addToast: AddToast
  /** Reload the workspace after a backup was restored */
  onRestored: () => Promise<void>
}

/** Resolves to the name of the copy made of the replaced data; null on PostgreSQL */
async function restoreBackup(file: File): Promise<string | null> {
  let backup: unknown
  try {
    backup = JSON.parse(await file.text())
  } catch {
    throw new Error('This file is not a JSON backup.')
  }
  const res = await fetch('/api/backup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(backup),
  })
  const result = await res.json().catch(() => null)
  if (!res.ok || !result?.success) throw new Error(result?.error || 'Failed to restore workspace')
  return result.previousCopy ?? null
}

export function DataSettings({ currency, deals, contacts, followUps, addToast, onRestored }: DataSettingsProps) {
  const [restoring, setRestoring] = useState(false)

  const exports = [
    {
      title: 'Deals',
      description: 'Stages, values, next actions, deliverables',
      count: deals.length,
      run: () => exportDealsCSV(deals, currency),
    },
    { title: 'Clients', description: 'Names, emails, phones, notes', count: contacts.length, run: () => exportContactsCSV(contacts) },
    { title: 'Follow-ups', description: 'Actions, dates, completion', count: followUps.length, run: () => exportFollowUpsCSV(followUps) },
  ]

  const restore = async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.target
    const file = input.files?.[0]
    if (!file) return
    try {
      if (!window.confirm('Restoring replaces everything in this workspace with the backup. Continue?')) return
      setRestoring(true)
      const previousCopy = await restoreBackup(file)
      await onRestored()
      addToast(previousCopy ? `Workspace restored. The data it replaced is in backups/${previousCopy}` : 'Workspace restored')
    } catch (err) {
      addToast(errorMessage(err, 'Failed to restore workspace'), undefined, 'warning')
    } finally {
      setRestoring(false)
      // Lets the same file be picked again
      input.value = ''
    }
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <SettingsHeader
        title="Export"
        action={
          <button
            type="button"
            onClick={() => {
              exports.forEach((e) => e.run())
              addToast(`Exported ${exports.length} CSV files`)
            }}
            className="primary-button text-[12px] py-1.5 px-3 min-h-0 shrink-0"
          >
            <Download size={13} />
            <span>Export all</span>
          </button>
        }
      >
        CSV files for Excel, Sheets or Notion.
      </SettingsHeader>

      <div className={`${CARD} divide-y divide-[#f0f1f3]`}>
        {exports.map(({ title, description, count, run }) => (
          <SettingsRow
            key={title}
            title={
              <>
                {title}
                <span className="text-[11px] font-mono text-[#266df0] bg-[#e9f0ff] px-2 py-0.5 rounded-[7px]">{count}</span>
              </>
            }
            description={description}
          >
            <button
              type="button"
              onClick={() => {
                run()
                addToast(`Exported ${title.toLowerCase()} to CSV`)
              }}
              className="select-button"
            >
              <Download size={13} className="text-[#266df0]" />
              <span>CSV</span>
            </button>
          </SettingsRow>
        ))}
      </div>

      <div className={CARD}>
        <SettingsRow
          title="Backup (JSON)"
          description="Full snapshot of your workspace. Restoring replaces current records."
        >
          <a href="/api/backup" download className="primary-button text-[12px] py-1.5 px-3 min-h-0">
            <Download size={13} />
            <span>Download backup</span>
          </a>
          <label className="select-button cursor-pointer focus-within:outline-2 focus-within:outline-[#266df0]">
            {restoring ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} className="text-[#266df0]" />}
            <span>{restoring ? 'Restoring…' : 'Restore'}</span>
            <input type="file" accept=".json,application/json" className="sr-only" disabled={restoring} onChange={restore} />
          </label>
        </SettingsRow>
      </div>
    </div>
  )
}
