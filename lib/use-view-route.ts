'use client'

import { useCallback, useEffect, useState } from 'react'
import { Route, View, parseHash, toHash } from '@/lib/view-route'

/** history.state.from: the view a deal was opened from, absent on a direct link */
const openedFrom = (): View | undefined => window.history.state?.from

function write(route: Route, mode: 'push' | 'replace', from?: View) {
  const { pathname, search } = window.location
  const url = pathname + search + toHash(route)
  window.history[mode === 'push' ? 'pushState' : 'replaceState']({ from }, '', url)
}

/** The current view, kept in the URL so links and the browser's Back button work */
export function useViewRoute() {
  const [route, setRoute] = useState<Route & { from?: View }>({ view: 'Home', dealId: null })

  useEffect(() => {
    const sync = () => setRoute({ ...parseHash(window.location.hash), from: openedFrom() })
    sync()
    window.addEventListener('popstate', sync)
    window.addEventListener('hashchange', sync)
    return () => {
      window.removeEventListener('popstate', sync)
      window.removeEventListener('hashchange', sync)
    }
  }, [])

  const navigate = useCallback((view: View, mode: 'push' | 'replace' = 'push') => {
    const next: Route = { view, dealId: null }
    if (toHash(next) !== window.location.hash) write(next, mode)
    setRoute(next)
  }, [])

  const openDeal = useCallback((dealId: string) => {
    const current = parseHash(window.location.hash)
    const next: Route = { view: 'Deal', dealId }
    // Deal to deal replaces the entry, so Back still leaves the deal view
    const inDeal = current.view === 'Deal'
    const from = inDeal ? openedFrom() : current.view
    write(next, inDeal ? 'replace' : 'push', from)
    setRoute({ ...next, from })
  }, [])

  const closeDeal = useCallback(() => {
    if (openedFrom()) window.history.back()
    else navigate('Deals', 'replace')
  }, [navigate])

  return {
    activeView: route.view,
    openDealId: route.dealId,
    dealReturnView: route.from ?? 'Deals',
    navigate,
    openDeal,
    closeDeal,
  }
}
