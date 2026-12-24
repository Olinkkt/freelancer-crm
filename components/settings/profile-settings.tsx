import { Calendar, Edit3 } from 'lucide-react'
import { CARD, SettingsRow, SettingsSection } from '@/components/settings/parts'
import { getOperatorInitials } from '@/lib/config'
import { browserTimeZone } from '@/lib/date-utils'
import { WorkspaceSettings } from '@/lib/crm-types'

interface ProfileSettingsProps {
  settings: WorkspaceSettings
  /** A passcode or AUTH_SECRET protects the workspace */
  authRequired: boolean
  onLock: () => void
  onEditProfile: () => void
  onShowCalendarFeed: () => void
}

export function ProfileSettings({
  settings,
  authRequired,
  onLock,
  onEditProfile,
  onShowCalendarFeed,
}: ProfileSettingsProps) {
  return (
    <div className="space-y-8 max-w-4xl">
      <SettingsSection title="Profile" description="Your name, email and role.">
        <div className={CARD}>
          <SettingsRow
            icon={
              <span className="avatar large shrink-0 font-semibold text-[15px]">
                {getOperatorInitials(settings.operatorName)}
              </span>
            }
            title={settings.operatorName}
            description={[settings.operatorEmail, settings.operatorRole].filter(Boolean).join(' · ')}
          >
            <button type="button" onClick={onEditProfile} className="select-button">
              <Edit3 size={13} className="text-slate-600" />
              <span>Edit</span>
            </button>
          </SettingsRow>
        </div>
      </SettingsSection>

      <SettingsSection title="Currency & locale" description="Used for deal values and dates.">
        <div className={`${CARD} divide-y divide-[#f0f1f3]`}>
          <SettingsRow title="Currency" description="Deal values and totals">
            <span className="font-mono text-[13px] text-[#1c1d1f]">
              {settings.currency} ({settings.currencySymbol.trim()})
            </span>
          </SettingsRow>
          <SettingsRow title="Locale" description="Date and number format">
            <span className="font-mono text-[13px] text-[#1c1d1f]">{settings.locale}</span>
          </SettingsRow>
          <SettingsRow title="Time zone" description="From your browser. Agents use it for “today” and “tomorrow”.">
            <span className="font-mono text-[13px] text-[#1c1d1f]">{settings.timeZone ?? browserTimeZone()}</span>
          </SettingsRow>
        </div>
      </SettingsSection>

      <SettingsSection title="Security" description="Passcode and session.">
        <div className={CARD}>
          <SettingsRow
            title={authRequired ? 'Passcode on' : 'Passcode off'}
            description={authRequired ? 'Session lasts 30 days.' : 'Anyone who can reach this app can open it.'}
          >
            {authRequired ? (
              <button type="button" onClick={onLock} className="primary-button text-[12px] py-1.5 px-3 min-h-0">
                Lock
              </button>
            ) : (
              <button type="button" onClick={onEditProfile} className="select-button">
                Set passcode
              </button>
            )}
          </SettingsRow>
        </div>
      </SettingsSection>

      <SettingsSection title="Calendar" description="Subscribe to next actions from any calendar app.">
        <div className={CARD}>
          <SettingsRow
            icon={<Calendar size={18} className="text-[#266df0] shrink-0" />}
            title="Calendar feed (.ics)"
            description="Works with Google, Apple and phone calendars."
          >
            <button type="button" onClick={onShowCalendarFeed} className="select-button">
              Get link
            </button>
          </SettingsRow>
        </div>
      </SettingsSection>
    </div>
  )
}
