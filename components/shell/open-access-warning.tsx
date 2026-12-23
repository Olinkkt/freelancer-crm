'use client'

import { useState } from 'react'
import { ShieldAlert } from 'lucide-react'

const STORAGE_KEY = 'crm:hide-open-access-warning'

function wasHidden() {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

/**
 * Shown while the CRM is reachable from other devices and has no passcode. It can be
 * hidden, because a VPN or a proxy with its own login may already protect it.
 */
export function OpenAccessWarning({ onSetPasscode }: { onSetPasscode: () => void }) {
  const [hidden, setHidden] = useState(wasHidden)
  if (hidden) return null

  const hide = () => {
    setHidden(true)
    try {
      localStorage.setItem(STORAGE_KEY, '1')
    } catch {
      // Storage is off: hidden until the next load
    }
  }

  return (
    <section className="open-access-warning" aria-label="Security warning">
      <ShieldAlert size={16} aria-hidden />
      <p>
        <strong>No passcode is set.</strong> Anyone who can reach this address can see and change your data.
      </p>
      <div>
        <button type="button" className="select-button" onClick={onSetPasscode}>
          Set passcode
        </button>
        <button type="button" className="text-button" onClick={hide} title="For a CRM that a VPN or proxy already protects">
          Hide
        </button>
      </div>
    </section>
  )
}
