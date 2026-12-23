'use client'

import { useState, type FormEvent } from 'react'
import { Loader2 } from 'lucide-react'
import { loginOperator } from '@/app/actions/auth'
import { FormError, INPUT } from '@/components/ui/form'
import { errorMessage } from '@/lib/action-result'
import { OPERATOR_CONFIG } from '@/lib/config'

interface OperatorGateProps {
  onAuthenticated: () => void
  operatorName?: string
}

export function OperatorGate({ onAuthenticated, operatorName }: OperatorGateProps) {
  const [passcode, setPasscode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!passcode.trim() || loading) return

    setLoading(true)
    setError(null)

    try {
      const res = await loginOperator(passcode)
      if (res.success) {
        onAuthenticated()
      } else {
        setError(res.error || 'Incorrect passcode')
      }
    } catch (err) {
      setError(errorMessage(err, 'Authentication error'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen w-full bg-[#f7f8fa] flex items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <div className="flex flex-col items-center text-center mb-6">
          <img src="/icon.svg" alt="" width={48} height={48} className="mb-4" />
          <h1 className="text-[22px] font-semibold tracking-[-0.03em] text-[#1c1d1f]">
            {operatorName || OPERATOR_CONFIG.name}
          </h1>
          <p className="text-[13px] text-slate-600 mt-1">{OPERATOR_CONFIG.appTitle}</p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="panel space-y-4"
        >
          <div>
            <label htmlFor="passcode" className="block text-xs font-semibold text-[#1c1d1f] mb-2">
              Passcode
            </label>
            <input
              id="passcode"
              type="password"
              autoFocus
              required
              autoComplete="current-password"
              value={passcode}
              onChange={(e) => {
                setPasscode(e.target.value)
                if (error) setError(null)
              }}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? 'passcode-error' : undefined}
              className={INPUT}
            />
          </div>

          <div id="passcode-error">
            <FormError>{error}</FormError>
          </div>

          <button
            type="submit"
            disabled={loading || !passcode.trim()}
            className="w-full h-10 flex items-center justify-center gap-2 px-4 bg-[#232529] hover:bg-[#101113] disabled:opacity-50 disabled:cursor-not-allowed text-white text-[13px] font-medium rounded-[10px] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#266df0]"
          >
            {loading ? (
              <>
                <Loader2 size={16} strokeWidth={1.5} className="animate-spin" />
                <span>Unlocking</span>
              </>
            ) : (
              <span>Unlock</span>
            )}
          </button>
        </form>
      </div>
    </div>
  )
}
