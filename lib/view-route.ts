/** Views and their URLs. The hash keeps it one page: #/deals, #/deals/<id> */

export const VIEWS = ['Home', 'Clients', 'Deals', 'Settings'] as const

/** 'Deal' is a single deal; the rest are in the navigation */
export type View = (typeof VIEWS)[number] | 'Deal'

export interface Route {
  view: View
  dealId: string | null
}

export function parseHash(hash: string): Route {
  const [section = '', id] = hash.replace(/^#\/?/, '').split('/')
  if (section === 'deals' && id) return { view: 'Deal', dealId: decode(id) }
  const view = VIEWS.find((v) => v.toLowerCase() === section) ?? 'Home'
  return { view, dealId: null }
}

export function toHash({ view, dealId }: Route): string {
  if (view === 'Deal' && dealId) return `#/deals/${encodeURIComponent(dealId)}`
  return view === 'Home' ? '' : `#/${view.toLowerCase()}`
}

function decode(value: string): string | null {
  try {
    return decodeURIComponent(value)
  } catch {
    return null
  }
}
