import { Search } from 'lucide-react'
import { getOperatorInitials } from '@/lib/config'

interface Props {
  operatorName: string
  activeView: string
  /** Set while a deal is open; the breadcrumb then links back */
  openedDealTitle?: string
  dealReturnView: string
  searchKey: string
  onBack: () => void
  onSearch: () => void
  onProfile: () => void
}

export function Topbar({ operatorName, activeView, openedDealTitle, dealReturnView, searchKey, onBack, onSearch, onProfile }: Props) {
  return (
    <header className="topbar">
      <div className="breadcrumbs">
        <span>Workspace</span>
        <span>/</span>
        {openedDealTitle !== undefined ? (
          <>
            <button type="button" onClick={onBack} className="cursor-pointer hover:text-[#1c1d1f]">
              {dealReturnView}
            </button>
            <span>/</span>
            <strong className="truncate max-w-[40ch]">{openedDealTitle}</strong>
          </>
        ) : (
          <strong>{activeView}</strong>
        )}
      </div>

      <div className="top-actions">
        <button
          type="button"
          onClick={onSearch}
          className="topbar-search"
          title={`Search workspace (${searchKey})`}
        >
          <Search size={14} />
          <span>Search workspace...</span>
          <span className="search-shortcut">{searchKey}</span>
        </button>

        <button type="button" className="avatar" title={operatorName} aria-label="Profile and settings" onClick={onProfile}>
          {getOperatorInitials(operatorName)}
        </button>
      </div>
    </header>
  )
}
