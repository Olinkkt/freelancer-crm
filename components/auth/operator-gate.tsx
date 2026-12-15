'use client'

import React, { useState } from 'react'
import { AlertCircle, Loader2 } from 'lucide-react'
import { loginOperator } from '@/app/actions/auth'
import { OPERATOR_CONFIG } from '@/lib/config'

interface OperatorGateProps {
  onAuthenticated: () => void
  operatorName?: string
}

export function OperatorGate({ onAuthenticated, operatorName }: OperatorGateProps) {
  const [passcode, setPasscode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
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
    } catch (err: any) {
      setError(err?.message || 'Authentication error')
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
          <p className="text-[13px] text-[#6f7988] mt-1">{OPERATOR_CONFIG.appTitle}</p>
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
              className="w-full h-10 px-3 bg-white border border-[#e4e7ec] rounded-[10px] text-base sm:text-[13px] text-[#1c1d1f] focus:outline-none focus:border-[#266df0] focus:ring-2 focus:ring-[#266df0]/15 transition-[border-color,box-shadow]"
            />
          </div>

          {error && (
            <div id="passcode-error" role="alert" className="flex items-center gap-2 p-2 rounded-lg bg-[#fdeceb] text-[#d92d20] text-xs">
              <AlertCircle size={16} strokeWidth={1.5} className="shrink-0" />
              <span>{error}</span>
            </div>
          )}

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
              <>
                <span>Unlock</span>
                <kbd aria-hidden className="px-2 py-0.5 rounded border border-white/20 font-mono text-[10px]">Enter</kbd>
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  )
}
