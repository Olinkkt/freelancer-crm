'use client'

import { useEffect, useState } from 'react'
import { DATA_MODES, DataMode, readDataMode } from '@/lib/home/worst-case'

const LABELS: Record<DataMode, string> = { worst: 'Worst case', empty: 'Empty', one: 'One', many: '1,000 deals' }

/** Dev-only switch between the workspace data and the stress fixtures. */
export function DataToggle() {
  const [mode, setMode] = useState<DataMode | null>(null)
  useEffect(() => setMode(readDataMode()), [])

  const pick = (next: DataMode | null) => {
    const url = new URL(window.location.href)
    if (next) url.searchParams.set('data', next)
    else url.searchParams.delete('data')
    window.location.assign(url)
  }

  return (
    <div className="fixed bottom-20 left-1/2 z-50 flex w-max max-w-[calc(100vw-16px)] -translate-x-1/2 flex-wrap justify-center gap-0.5 whitespace-nowrap rounded-2xl bg-neutral-200 p-0.5 font-[system-ui] text-[11px] min-[761px]:bottom-3">
      {[null, ...DATA_MODES].map((m) => (
        <button
          key={m ?? 'real'}
          type="button"
          aria-pressed={mode === m}
          onClick={() => pick(m)}
          className={`rounded-full px-2.5 py-1 ${mode === m ? 'bg-white text-neutral-900' : 'text-neutral-600'}`}
        >
          {m ? LABELS[m] : 'Your data'}
        </button>
      ))}
    </div>
  )
}
