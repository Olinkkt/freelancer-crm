'use client'

import { useState } from 'react'
import { ApiTokensSettings } from '@/components/settings/api-tokens-settings'
import { DataSettings } from '@/components/settings/data-settings'
import { InvoicerSettings } from '@/components/settings/invoicer-settings'
import { ProfileSettings } from '@/components/settings/profile-settings'
import { ShortcutsSettings } from '@/components/settings/shortcuts-settings'
import { Contact, Deal, FollowUpItem, WorkspaceSettings } from '@/lib/crm-types'
import { onTabListKeyDown } from '@/lib/tab-keys'
import type { AddToast } from '@/lib/use-toasts'

const TABS = ['Profile', 'Shortcuts', 'Data', 'API', 'Invoicer'] as const

interface SettingsViewProps {
  settings: WorkspaceSettings
  /** A passcode or AUTH_SECRET protects the workspace */
  authRequired: boolean
  deals: Deal[]
  contacts: Contact[]
  followUps: FollowUpItem[]
  addToast: AddToast
  onLock: () => void
  onEditProfile: () => void
  onShowCalendarFeed: () => void
  /** Reload the workspace after a backup was restored */
  onRestored: () => Promise<void>
}

export function SettingsView({
  settings,
  authRequired,
  deals,
  contacts,
  followUps,
  addToast,
  onLock,
  onEditProfile,
  onShowCalendarFeed,
  onRestored,
}: SettingsViewProps) {
  const [tab, setTab] = useState<(typeof TABS)[number]>('Profile')

  return (
    <>
      <section className="page-heading">
        <h1>Settings</h1>
      </section>

      <div className="tabs mb-8" role="tablist" aria-label="Settings" onKeyDown={onTabListKeyDown}>
        {TABS.map((name) => (
          <button
            key={name}
            type="button"
            role="tab"
            aria-selected={tab === name}
            aria-controls="settings-panel"
            tabIndex={tab === name ? 0 : -1}
            className={tab === name ? 'tab-active' : ''}
            onClick={() => setTab(name)}
          >
            {name}
          </button>
        ))}
      </div>

      <div id="settings-panel" role="tabpanel" aria-label={tab}>
        {tab === 'Profile' && (
          <ProfileSettings
            settings={settings}
            authRequired={authRequired}
            onLock={onLock}
            onEditProfile={onEditProfile}
            onShowCalendarFeed={onShowCalendarFeed}
          />
        )}
        {tab === 'Shortcuts' && <ShortcutsSettings />}
        {tab === 'Data' && (
          <DataSettings
            currency={settings.currency}
            deals={deals}
            contacts={contacts}
            followUps={followUps}
            addToast={addToast}
            onRestored={onRestored}
          />
        )}
        {tab === 'API' && <ApiTokensSettings />}
        {tab === 'Invoicer' && <InvoicerSettings />}
      </div>
    </>
  )
}
