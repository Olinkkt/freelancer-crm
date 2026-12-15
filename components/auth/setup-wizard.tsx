'use client'

import React, { useState } from 'react'
import { AlertCircle, Loader2 } from 'lucide-react'
import { claimWorkspaceAction } from '@/app/actions/auth'
import { WorkspaceSettings } from '@/lib/crm-types'
import { OPERATOR_CONFIG } from '@/lib/config'

interface SetupWizardProps {
  onSetupComplete: (settings: WorkspaceSettings) => void
  envAuthRequired?: boolean
}

const CURRENCIES = [
  { code: 'USD', symbol: '$', label: 'USD ($) — United States Dollar', locale: 'en-US' },
  { code: 'EUR', symbol: '€', label: 'EUR (€) — Euro', locale: 'de-DE' },
  { code: 'GBP', symbol: '£', label: 'GBP (£) — British Pound', locale: 'en-GB' },
  { code: 'CZK', symbol: 'Kč', label: 'CZK (Kč) — Czech Koruna', locale: 'cs-CZ' },
  { code: 'CAD', symbol: '$', label: 'CAD ($) — Canadian Dollar', locale: 'en-CA' },
  { code: 'AUD', symbol: '$', label: 'AUD ($) — Australian Dollar', locale: 'en-AU' },
  { code: 'CHF', symbol: 'CHF', label: 'CHF — Swiss Franc', locale: 'de-CH' },
]

// Same field and label styling as the passcode screen (operator-gate)
const FIELD =
  'w-full h-10 px-3 bg-white border border-[#e4e7ec] rounded-[10px] text-base sm:text-[13px] text-[#1c1d1f] placeholder:text-[#9fa1a7] focus:outline-none focus:border-[#266df0] focus:ring-2 focus:ring-[#266df0]/15 transition-[border-color,box-shadow]'
const LABEL = 'block text-xs font-semibold text-[#1c1d1f] mb-2'
const HINT = 'text-[11px] text-[#6f7988]'

export function SetupWizard({ onSetupComplete, envAuthRequired }: SetupWizardProps) {
  const defaultCurrency = CURRENCIES.find((c) => c.code === OPERATOR_CONFIG.currency) || CURRENCIES[0]
  const [operatorName, setOperatorName] = useState('')
  const [operatorEmail, setOperatorEmail] = useState('')
  const [selectedCurrency, setSelectedCurrency] = useState(defaultCurrency)
  const [setupToken, setSetupToken] = useState('')
  const [passcode, setPasscode] = useState('')
  const [confirmPasscode, setConfirmPasscode] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!operatorName.trim() || !operatorEmail.trim()) {
      setError('Please provide your name and email.')
      return
    }

    if (envAuthRequired && !setupToken.trim()) {
      setError('AUTH_SECRET is required to claim this deployment.')
      return
    }

    if (passcode.trim() && passcode !== confirmPasscode) {
      setError('Passcodes do not match. Please verify your entry.')
      return
    }

    setLoading(true)
    setError(null)

    try {
      const res = await claimWorkspaceAction({
        operatorName: operatorName.trim(),
        operatorEmail: operatorEmail.trim(),
        currency: selectedCurrency.code,
        currencySymbol: selectedCurrency.symbol,
        locale: selectedCurrency.locale,
        passcode: passcode.trim() || undefined,
        setupToken: setupToken.trim() || undefined,
      })

      if (res.success && res.settings) {
        onSetupComplete(res.settings)
      } else {
        setError(res.error || 'Failed to initialize workspace')
      }
    } catch (err: any) {
      setError(err?.message || 'Setup error')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen w-full bg-[#f7f8fa] flex items-center justify-center p-4">
      <div className="w-full max-w-lg">
        <div className="flex flex-col items-center text-center mb-6">
          <img src="/icon.svg" alt="" width={48} height={48} className="mb-4" />
          <h1 className="text-[22px] font-semibold tracking-[-0.03em] text-[#1c1d1f]">Claim your workspace</h1>
          <p className="text-[13px] text-[#6f7988] mt-1">Set up your profile, currency and passcode.</p>
        </div>

        <form onSubmit={handleSubmit} className="panel space-y-4">
          {error && (
            <div role="alert" className="flex items-center gap-2 p-2 rounded-lg bg-[#fdeceb] text-[#d92d20] text-xs">
              <AlertCircle size={16} strokeWidth={1.5} className="shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label htmlFor="setup-name" className={LABEL}>Your full name *</label>
            <input
              id="setup-name"
              type="text"
              required
              autoFocus
              value={operatorName}
              onChange={(e) => setOperatorName(e.target.value)}
              placeholder="e.g. Alex Morgan"
              className={FIELD}
            />
          </div>

          <div>
            <label htmlFor="setup-email" className={LABEL}>Work email *</label>
            <input
              id="setup-email"
              type="email"
              required
              value={operatorEmail}
              onChange={(e) => setOperatorEmail(e.target.value)}
              placeholder="alex@studio.design"
              className={FIELD}
            />
          </div>

          <div>
            <label htmlFor="setup-currency" className={LABEL}>Default currency *</label>
            <select
              id="setup-currency"
              value={selectedCurrency.code}
              onChange={(e) => {
                const found = CURRENCIES.find((c) => c.code === e.target.value)
                if (found) setSelectedCurrency(found)
              }}
              className={`${FIELD} cursor-pointer`}
            >
              {CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>{c.label}</option>
              ))}
            </select>
          </div>

          {envAuthRequired && (
            <div className="pt-4 border-t border-[#f0f1f3]">
              <label htmlFor="setup-token" className="block text-xs font-semibold text-[#925807] mb-1">
                Deployment setup key (AUTH_SECRET) *
              </label>
              <p className={`${HINT} mb-2`}>This server is protected by AUTH_SECRET. Enter it to claim ownership.</p>
              <input
                id="setup-token"
                type="password"
                required
                value={setupToken}
                onChange={(e) => setSetupToken(e.target.value)}
                placeholder="Enter AUTH_SECRET"
                className={FIELD}
              />
            </div>
          )}

          <div className="pt-4 border-t border-[#f0f1f3]">
            <span className="block text-xs font-semibold text-[#1c1d1f] mb-1">Passcode</span>
            <p className={`${HINT} mb-2`}>Optional. Leave blank to keep the workspace open.</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="password"
                aria-label="Set passcode"
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="Set passcode"
                className={FIELD}
              />
              <input
                type="password"
                aria-label="Confirm passcode"
                value={confirmPasscode}
                onChange={(e) => setConfirmPasscode(e.target.value)}
                placeholder="Confirm passcode"
                className={FIELD}
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full h-10 flex items-center justify-center gap-2 px-4 bg-[#232529] hover:bg-[#101113] disabled:opacity-50 disabled:cursor-not-allowed text-white text-[13px] font-medium rounded-[10px] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#266df0]"
          >
            {loading ? (
              <>
                <Loader2 size={16} strokeWidth={1.5} className="animate-spin" />
                <span>Setting up</span>
              </>
            ) : (
              <span>Get started</span>
            )}
          </button>
        </form>
      </div>
    </div>
  )
}
