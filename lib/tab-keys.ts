import type { KeyboardEvent } from 'react'

/**
 * Arrow keys, Home and End for a `role="tablist"`: moves to that tab and selects it.
 * Only the selected tab is in the Tab order, so give the others tabIndex -1.
 */
export function onTabListKeyDown(e: KeyboardEvent<HTMLElement>) {
  const tabs = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')]
  const at = tabs.indexOf(e.target as HTMLElement)
  if (at === -1 || e.ctrlKey || e.metaKey || e.altKey) return
  const target = {
    ArrowRight: tabs[(at + 1) % tabs.length],
    ArrowLeft: tabs[(at - 1 + tabs.length) % tabs.length],
    Home: tabs[0],
    End: tabs[tabs.length - 1],
  }[e.key]
  if (!target) return
  e.preventDefault()
  target.focus()
  target.click()
}
