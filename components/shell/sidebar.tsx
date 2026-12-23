import { LayoutDashboard, Settings2, Users, WalletCards, type LucideIcon } from 'lucide-react'
import type { View } from '@/lib/view-route'

interface Props {
  operatorName: string
  activeView: View
  clientCount: number
  dealCount: number
  onNavigate: (view: View) => void
}

/** Desktop sidebar plus the bottom nav that replaces it on phones */
export function Sidebar({ operatorName, activeView, clientCount, dealCount, onNavigate }: Props) {
  // A single deal belongs under Deals
  const current = activeView === 'Deal' ? 'Deals' : activeView
  const items: { view: View; icon: LucideIcon; badge?: number; group: 'Workspace' | 'Manage' }[] = [
    { view: 'Home', icon: LayoutDashboard, group: 'Workspace' },
    { view: 'Clients', icon: Users, badge: clientCount, group: 'Workspace' },
    { view: 'Deals', icon: WalletCards, badge: dealCount, group: 'Workspace' },
    { view: 'Settings', icon: Settings2, group: 'Manage' },
  ]

  return (
    <>
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">{operatorName.charAt(0) || 'S'}</span>
          <span>{operatorName}</span>
        </div>
        <nav className="nav-group" aria-label="Primary navigation">
          {items.map(({ view, icon: Icon, badge, group }, i) => (
            <div key={view} className="contents">
              {group !== items[i - 1]?.group && <p className={`nav-label ${i > 0 ? 'second' : ''}`}>{group}</p>}
              <button
                type="button"
                className={`nav-item ${current === view ? 'active' : ''}`}
                aria-current={current === view ? 'page' : undefined}
                onClick={() => onNavigate(view)}
              >
                <Icon size={17} strokeWidth={1.8} />
                <span>{view}</span>
                {badge !== undefined && <span className="nav-badge">{badge}</span>}
              </button>
            </div>
          ))}
        </nav>
      </aside>

      {/* The sidebar is hidden below 760px */}
      <nav className="mobile-nav" aria-label="Primary navigation (mobile)">
        {items.map(({ view, icon: Icon }) => (
          <button
            key={view}
            type="button"
            className={current === view ? 'active' : ''}
            aria-current={current === view ? 'page' : undefined}
            onClick={() => onNavigate(view)}
          >
            <Icon size={19} strokeWidth={1.8} />
            <span>{view}</span>
          </button>
        ))}
      </nav>
    </>
  )
}
