'use client'

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { CornerDownLeft, Search, X } from 'lucide-react'
import {
  CATEGORIES,
  buildPaletteItems,
  searchPalette,
  type Category,
  type PaletteCommands,
  type PaletteItem,
} from '@/components/command-palette/palette-items'
import { Contact, Deal } from '@/lib/crm-types'
import { bindingLabel, matches } from '@/lib/shortcuts'
import { useModKey } from '@/lib/use-mod-key'
import { useShortcuts } from '@/lib/use-shortcuts'

const FILTERS: (Category | null)[] = [null, ...CATEGORIES]
/** Rows per group until something is typed or a category is picked */
const PREVIEW_ROWS = 5

interface CommandPaletteProps {
  deals: Deal[]
  clients: Contact[]
  commands: PaletteCommands
  onClose: () => void
}

function Key({ children }: { children: ReactNode }) {
  return (
    <kbd className="px-1.5 py-0.5 text-[11px] font-mono font-medium text-slate-600 bg-white border border-[#e4e7ec] rounded-[5px]">
      {children}
    </kbd>
  )
}

/** ⌘K: search everything, run commands. Mount it only while it is open. */
export function CommandPalette({ deals, clients, commands, onClose }: CommandPaletteProps) {
  const shortcuts = useShortcuts()
  const modKey = useModKey()
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<Category | null>(null)
  const [selected, setSelected] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)

  const items = useMemo(() => buildPaletteItems(deals, clients, commands), [deals, clients, commands])
  const { results, totals } = useMemo(() => {
    const found = searchPalette(items, query, category)
    const totals = new Map<Category, number>()
    const results = found.filter((item) => {
      const n = (totals.get(item.category) ?? 0) + 1
      totals.set(item.category, n)
      return query.trim() || category || n <= PREVIEW_ROWS
    })
    return { results, totals }
  }, [items, query, category])

  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [selected, results])

  const search = (text: string) => {
    setQuery(text)
    setSelected(0)
  }
  const filter = (next: Category | null) => {
    setCategory(next)
    setSelected(0)
  }
  const move = (delta: number) => setSelected((i) => (results.length ? (i + delta + results.length) % results.length : 0))
  const run = (item?: PaletteItem) => {
    if (!item) return
    onClose()
    item.run()
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || matches(e, shortcuts.paletteNext)) move(1)
    else if (e.key === 'ArrowUp' || matches(e, shortcuts.palettePrev)) move(-1)
    else if (e.key === 'Enter') run(results[selected])
    else if (e.key === 'Escape') onClose()
    else if (e.key === 'Tab') {
      const at = FILTERS.indexOf(category) + (e.shiftKey ? -1 : 1)
      filter(FILTERS[(at + FILTERS.length) % FILTERS.length])
    } else return
    e.preventDefault()
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[10vh] px-4 bg-[#10141c]/30"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        className="w-full max-w-2xl max-h-[78vh] flex flex-col bg-white rounded-[12px] shadow-xl border border-[#e4e7ec] overflow-hidden animate-in fade-in zoom-in-95 motion-reduce:zoom-in-100 duration-150"
        onKeyDown={onKeyDown}
      >
        <div className="flex items-center px-4 py-3.5 border-b border-[#edf0f3] gap-3">
          <Search size={18} className="text-slate-600 shrink-0" />
          <input
            autoFocus
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-results"
            aria-activedescendant={results[selected] && `palette-${results[selected].id}`}
            aria-label="Search deals, clients and commands"
            value={query}
            onChange={(e) => search(e.target.value)}
            placeholder="Search everything, or # deals, @ clients, > actions"
            className="flex-1 min-w-0 bg-transparent text-base sm:text-[14px] text-[#1c1d1f] placeholder:text-slate-700 focus:outline-none font-medium"
          />
          {query && (
            <button
              type="button"
              tabIndex={-1}
              aria-label="Clear search"
              onClick={() => search('')}
              className="text-slate-600 hover:text-[#1c1d1f] p-1 rounded-[6px]"
            >
              <X size={14} />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 px-4 py-2 border-b border-[#f0f1f3] bg-[#fafbfc] overflow-x-auto text-[11px]">
          {FILTERS.map((option) => (
            <button
              key={option ?? 'All'}
              type="button"
              tabIndex={-1}
              aria-pressed={category === option}
              onClick={() => filter(option)}
              className={`px-2.5 py-1 rounded-[7px] font-medium transition-colors ${
                category === option ? 'bg-[#232529] text-white' : 'text-slate-600 hover:bg-[#edf0f3] hover:text-[#1c1d1f]'
              }`}
            >
              {option ?? 'All'}
            </button>
          ))}
        </div>

        <div ref={listRef} id="palette-results" role="listbox" aria-label="Results" className="flex-1 overflow-y-auto p-2">
          {results.length === 0 && (
            <p className="py-12 text-center text-[13px] text-slate-600">Nothing matches &ldquo;{query}&rdquo;</p>
          )}
          {[...totals.keys()].map((name) => (
            <div key={name} role="group" aria-label={name} className="pt-2 first:pt-0">
              <div className="px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-600 flex justify-between">
                <span>{name}</span>
                <span className="font-medium font-mono">{totals.get(name)}</span>
              </div>
              {results.map((item, i) =>
                item.category !== name ? null : (
                  <PaletteRow
                    key={item.id}
                    item={item}
                    shortcut={item.shortcut && bindingLabel(shortcuts[item.shortcut], modKey)}
                    selected={i === selected}
                    onHover={() => setSelected(i)}
                    onRun={() => run(item)}
                  />
                )
              )}
            </div>
          ))}
        </div>

        <div className="px-4 py-2.5 border-t border-[#edf0f3] bg-[#fafbfc] flex items-center gap-3 text-[11px] text-slate-600">
          <span>
            <Key>↑↓</Key> move
          </span>
          <span>
            <Key>↵</Key> open
          </span>
          <span>
            <Key>Tab</Key> filter
          </span>
          <span>
            <Key>Esc</Key> close
          </span>
        </div>
      </div>
    </div>
  )
}

interface PaletteRowProps {
  item: PaletteItem
  shortcut?: string
  selected: boolean
  onHover: () => void
  onRun: () => void
}

function PaletteRow({ item, shortcut, selected, onHover, onRun }: PaletteRowProps) {
  return (
    <div
      id={`palette-${item.id}`}
      role="option"
      aria-selected={selected}
      onClick={onRun}
      // move, not enter: rows scrolling under a still pointer must not steal the selection
      onMouseMove={() => !selected && onHover()}
      className={`flex items-center gap-3 px-3 py-2 rounded-[10px] cursor-pointer ${selected ? 'bg-[#f1f5ff]' : ''}`}
    >
      <span className="shrink-0">{item.icon}</span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className={`text-[13px] font-medium truncate ${selected ? 'text-[#266df0]' : 'text-[#1c1d1f]'}`}>
            {item.title}
          </span>
          {item.badge && (
            <span className="shrink-0 px-1.5 py-0.5 text-[11px] rounded-[7px] font-mono font-medium bg-[#e9f0ff] text-[#266df0]">
              {item.badge}
            </span>
          )}
        </div>
        {item.subtitle && <p className="text-[11px] text-slate-600 truncate mt-0.5">{item.subtitle}</p>}
      </div>
      {shortcut && <Key>{shortcut}</Key>}
      {selected && <CornerDownLeft size={13} className="text-[#266df0] shrink-0" />}
    </div>
  )
}
