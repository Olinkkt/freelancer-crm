import { LayoutDashboard, Settings2, Users, WalletCards } from 'lucide-react'

function NavItem({
  icon: Icon,
  label,
  active = false,
  badge,
  onClick,
}: {
  icon: typeof LayoutDashboard
  label: string
  active?: boolean
  badge?: string
  onClick?: () => void
}) {
  return (
    <button
      className={`nav-item ${active ? 'active' : ''}`}
      onClick={onClick}
    >
      <Icon size={17} strokeWidth={1.8} />
      <span>{label}</span>
      {badge && <span className="nav-badge">{badge}</span>}
    </button>
  )
}

interface Props {
  operatorName: string
  activeView: string
  clientCount: number
  dealCount: number
  onNavigate: (view: string) => void
}

/** Desktop sidebar plus the bottom nav that replaces it on phones */
export function Sidebar({ operatorName, activeView, clientCount, dealCount, onNavigate }: Props) {
  return (
    <>
      {/* SIDEBAR */}
      <aside className="sidebar">

        <div className="brand">
          <span className="brand-mark">{operatorName.charAt(0) || 'S'}</span>
          <span>{operatorName}</span>
        </div>
        <nav className="nav-group" aria-label="Primary navigation">
          <p className="nav-label">Workspace</p>
          <NavItem
            icon={LayoutDashboard}
            label="Home"
            active={activeView === 'Home'}
            onClick={() => onNavigate('Home')}
          />
          <NavItem
            icon={Users}
            label="Clients"
            badge={String(clientCount)}
            active={activeView === 'Clients'}
            onClick={() => onNavigate('Clients')}
          />
          <NavItem
            icon={WalletCards}
            label="Deals"
            badge={String(dealCount)}
            active={activeView === 'Deals'}
            onClick={() => onNavigate('Deals')}
          />
          <p className="nav-label second">Manage</p>
          <NavItem
            icon={Settings2}
            label="Settings"
            active={activeView === 'Settings'}
            onClick={() => onNavigate('Settings')}
          />
        </nav>

      </aside>

      {/* MOBILE NAV (sidebar is hidden below 760px) */}
      <nav className="mobile-nav" aria-label="Primary navigation (mobile)">
        {[
          { label: 'Home', icon: LayoutDashboard },
          { label: 'Clients', icon: Users },
          { label: 'Deals', icon: WalletCards },
          { label: 'Settings', icon: Settings2 },
        ].map(({ label, icon: Icon }) => (
          <button
            key={label}
            type="button"
            className={activeView === label ? 'active' : ''}
            aria-current={activeView === label ? 'page' : undefined}
            onClick={() => onNavigate(label)}
          >
            <Icon size={19} strokeWidth={1.8} />
            <span>{label}</span>
          </button>
        ))}
      </nav>
    </>
  )
}
