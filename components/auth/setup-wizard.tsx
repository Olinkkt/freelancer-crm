'use client'

import { useState, type FormEvent } from 'react'
import { Loader2 } from 'lucide-react'
import { claimWorkspaceAction } from '@/app/actions/auth'
import { FormError, INPUT } from '@/components/ui/form'
import { errorMessage } from '@/lib/action-result'
import { CURRENCIES } from '@/lib/currencies'
import { WorkspaceSettings } from '@/lib/crm-types'
import { MIN_PASSCODE_LENGTH, OPERATOR_CONFIG, passcodeProblem } from '@/lib/config'

interface SetupWizardProps {
  onSetupComplete: (settings: WorkspaceSettings) => void
  envAuthRequired?: boolean
  /** Other devices can reach this address and nothing protects it */
  openToNetwork?: boolean
}

const LABEL = 'block text-xs font-semibold text-[#1c1d1f] mb-2'
const HINT = 'text-[11px] text-slate-600'

export function SetupWizard({ onSetupComplete, envAuthRequired, openToNetwork }: SetupWizardProps) {
  const defaultCurrency = CURRENCIES.find((c) => c.code === OPERATOR_CONFIG.currency) || CURRENCIES[0]
  const [operatorName, setOperatorName] = useState('')
  const [operatorEmail, setOperatorEmail] = useState('')
  const [selectedCurrency, setSelectedCurrency] = useState(defaultCurrency)
  const [setupToken, setSetupToken] = useState('')
  const [passcode, setPasscode] = useState('')
  const [confirmPasscode, setConfirmPasscode] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!operatorName.trim() || !operatorEmail.trim()) {
      setError('Please provide your name and email.')
      return
    }

    if (envAuthRequired && !setupToken.trim()) {
      setError('AUTH_SECRET is required to claim this deployment.')
      return
    }

    const problem = passcodeProblem(passcode)
    if (problem) {
      setError(problem)
      return
    }

    if (passcode !== confirmPasscode) {
      setError('Passcodes do not match. Please verify your entry.')
      return
    }

    if (
      !passcode.trim() &&
      !envAuthRequired &&
      !window.confirm(
        'Continue without a passcode?\n\nAnyone who can open this address can read and change your data, and a malicious website open in your browser might too. You can set one later in Settings.'
      )
    ) {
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
    } catch (err) {
      setError(errorMessage(err, 'Setup error'))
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
          <p className="text-[13px] text-slate-600 mt-1">Set up your profile, currency and passcode.</p>
        </div>

        <form onSubmit={handleSubmit} className="panel space-y-4">
          <FormError>{error}</FormError>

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
              className={INPUT}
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
              className={INPUT}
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
              className={`${INPUT} cursor-pointer`}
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
                className={INPUT}
              />
            </div>
          )}

          <div className="pt-4 border-t border-[#f0f1f3]">
            <span className="block text-xs font-semibold text-[#1c1d1f] mb-1">Passcode</span>
            {openToNetwork ? (
              <p className="text-[11px] text-[#925807] mb-2">
                Recommended: other devices can reach this address. Without a passcode, anyone who opens it can see your data.
                Use at least {MIN_PASSCODE_LENGTH} characters.
              </p>
            ) : (
              <p className={`${HINT} mb-2`}>Recommended, at least {MIN_PASSCODE_LENGTH} characters. Leave blank to keep the workspace open.</p>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="password"
                aria-label="Set passcode"
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="Set passcode"
                className={INPUT}
              />
              <input
                type="password"
                aria-label="Confirm passcode"
                value={confirmPasscode}
                onChange={(e) => setConfirmPasscode(e.target.value)}
                placeholder="Confirm passcode"
                className={INPUT}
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
