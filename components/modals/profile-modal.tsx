'use client'

import { useState, type FormEvent } from 'react'
import { updateWorkspaceSettingsAction } from '@/app/actions/auth'
import { Field, FormActions, FormError, INPUT } from '@/components/ui/form'
import { Modal } from '@/components/ui/modal'
import { errorMessage } from '@/lib/action-result'
import { WorkspaceSettings } from '@/lib/crm-types'
import { CURRENCIES, LOCALES } from '@/lib/currencies'

interface ProfileModalProps {
  settings: WorkspaceSettings
  /** Start in the passcode field instead of the name */
  focusPasscode?: boolean
  onClose: () => void
  onSaved: (updated: WorkspaceSettings) => void
}

export function ProfileModal({ settings, focusPasscode, onClose, onSaved }: ProfileModalProps) {
  const [name, setName] = useState(settings.operatorName)
  const [email, setEmail] = useState(settings.operatorEmail)
  const [role, setRole] = useState(settings.operatorRole)
  const [currency, setCurrency] = useState({ code: settings.currency, symbol: settings.currencySymbol })
  const [locale, setLocale] = useState(settings.locale)
  const [passcode, setPasscode] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // A backup or the API can bring a currency or locale that isn't on the list: offer it too, don't replace it
  const currencies = CURRENCIES.some((c) => c.code === settings.currency)
    ? CURRENCIES
    : [{ code: settings.currency, symbol: settings.currencySymbol, label: settings.currency, locale: settings.locale }, ...CURRENCIES]
  const locales = LOCALES.some((l) => l.code === locale) ? LOCALES : [{ code: locale, label: locale }, ...LOCALES]

  const save = async (e?: FormEvent) => {
    e?.preventDefault()
    if (loading) return
    if (!name.trim() || !email.trim()) return setError('Name and email are required.')
    if (passcode.trim() !== confirmation.trim()) return setError('Passcodes do not match.')

    setLoading(true)
    setError(null)
    try {
      const res = await updateWorkspaceSettingsAction({
        operatorName: name,
        operatorEmail: email,
        operatorRole: role,
        currency: currency.code,
        currencySymbol: currency.symbol,
        locale,
        newPasscode: passcode.trim() || undefined,
      })
      if (!res.success || !res.settings) return setError(res.error || 'Failed to update settings')
      onSaved(res.settings)
      onClose()
    } catch (err) {
      setError(errorMessage(err, 'Failed to update settings'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <Modal title="Profile & preferences" size="lg" onClose={onClose} onSubmit={save}>
      <form onSubmit={save} className="p-6 space-y-4 overflow-y-auto">
        <FormError>{error}</FormError>
        <Field label="Full name *">
          <input data-autofocus={focusPasscode ? undefined : true} type="text" required value={name} onChange={(e) => setName(e.target.value)} className={INPUT} />
        </Field>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Work email *">
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className={INPUT} />
          </Field>
          <Field label="Role">
            <input type="text" value={role} onChange={(e) => setRole(e.target.value)} className={INPUT} />
          </Field>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Currency" hint="Changes the symbol only. Amounts are not converted.">
            <select
              value={currency.code}
              onChange={(e) => {
                const picked = currencies.find((c) => c.code === e.target.value)
                if (!picked) return
                setCurrency(picked)
                setLocale(picked.locale)
              }}
              className={INPUT}
            >
              {currencies.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Locale" hint="Date and number format.">
            <select value={locale} onChange={(e) => setLocale(e.target.value)} className={INPUT}>
              {locales.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div className="pt-4 border-t border-[#f0f1f3] grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="New passcode" hint="Leave blank to keep the current one.">
            <input
              data-autofocus={focusPasscode || undefined}
              type="password"
              autoComplete="new-password"
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              className={INPUT}
            />
          </Field>
          <Field label="Repeat passcode">
            <input
              type="password"
              autoComplete="new-password"
              value={confirmation}
              onChange={(e) => setConfirmation(e.target.value)}
              className={INPUT}
            />
          </Field>
        </div>
        <FormActions submitLabel="Save changes" loading={loading} onCancel={onClose} />
      </form>
    </Modal>
  )
}
