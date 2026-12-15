'use client'

import { useState } from 'react'

const STEP = 50

/** Shows `cap` rows, then reveals the rest in steps so a huge list never renders at once. */
export function useMore<T>(items: T[], cap: number) {
  const [limit, setLimit] = useState(cap)
  const hidden = Math.max(0, items.length - limit)
  return {
    visible: items.slice(0, limit),
    controls: (hidden > 0 || (limit > cap && items.length > cap)) && (
      <div className="flex gap-4">
        {hidden > 0 && (
          <button type="button" className="home-more" onClick={() => setLimit((n) => n + STEP)}>
            +{Math.min(hidden, STEP)} more{hidden > STEP ? ` of ${hidden}` : ''}
          </button>
        )}
        {limit > cap && (
          <button type="button" className="home-more" onClick={() => setLimit(cap)}>
            Show less
          </button>
        )}
      </div>
    ),
  }
}
