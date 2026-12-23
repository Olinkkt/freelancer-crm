import type { ReactNode } from 'react'
import {
  FileText,
  Keyboard,
  LayoutDashboard,
  PlusCircle,
  Settings2,
  UserPlus,
  Users,
  WalletCards,
  type LucideIcon,
} from 'lucide-react'
import { Contact, Deal, nextActionLabel } from '@/lib/crm-types'
import { fuzzyScoreFields } from '@/lib/fuzzy'
import type { ShortcutId } from '@/lib/shortcuts'
import type { View } from '@/lib/view-route'

/** Also the order groups are listed in until something is typed */
export const CATEGORIES = ['Actions', 'Navigation', 'Deals', 'Clients', 'Notes'] as const
export type Category = (typeof CATEGORIES)[number]

/** Typing one of these first limits the search to a category */
const PREFIXES: Record<string, Category> = { '>': 'Actions', '@': 'Clients', '#': 'Deals' }

export interface PaletteItem {
  id: string
  category: Category
  title: string
  subtitle?: string
  badge?: string
  shortcut?: ShortcutId
  icon: ReactNode
  run: () => void
}

/** What the palette can do; the page decides how */
export interface PaletteCommands {
  navigate: (view: View) => void
  newDeal: () => void
  newClient: () => void
  showShortcuts: () => void
  openDeal: (deal: Deal) => void
  openClient: (client: Contact) => void
  openNotes: (dealId: string) => void
}

const icon = (Icon: LucideIcon, accent = false) => (
  <Icon size={15} className={accent ? 'text-[#266df0]' : 'text-slate-600'} />
)
const initial = (name: string, colors: string) => (
  <span className={`w-5 h-5 rounded-[6px] flex items-center justify-center text-[11px] font-semibold ${colors}`}>
    {name.charAt(0)}
  </span>
)

export function buildPaletteItems(deals: Deal[], clients: Contact[], go: PaletteCommands): PaletteItem[] {
  const toView = (view: View, subtitle: string, Icon: LucideIcon, shortcut: ShortcutId): PaletteItem => ({
    id: `go-${view}`,
    category: 'Navigation',
    title: `Go to ${view}`,
    subtitle,
    shortcut,
    icon: icon(Icon),
    run: () => go.navigate(view),
  })

  return [
    ...deals.map((deal): PaletteItem => ({
      id: `notes-${deal.id}`,
      category: 'Notes',
      title: `Notes: ${deal.title}`,
      subtitle: `${deal.contactName} • ${deal.notes?.trim().split('\n')[0] || 'No notes yet'}`,
      icon: icon(FileText),
      run: () => go.openNotes(deal.id),
    })),
    {
      id: 'new-deal',
      category: 'Actions',
      title: 'New deal',
      subtitle: 'Add a deal for a client',
      shortcut: 'newDeal',
      icon: icon(PlusCircle, true),
      run: go.newDeal,
    },
    {
      id: 'new-client',
      category: 'Actions',
      title: 'New client',
      subtitle: 'Add someone you work with',
      shortcut: 'newClient',
      icon: icon(UserPlus),
      run: go.newClient,
    },
    {
      id: 'shortcuts',
      category: 'Actions',
      title: 'Keyboard shortcuts',
      subtitle: 'See all of them',
      shortcut: 'help',
      icon: icon(Keyboard),
      run: go.showShortcuts,
    },
    toView('Home', 'What needs you today, and active projects', LayoutDashboard, 'goHome'),
    toView('Deals', 'All deals, by stage', WalletCards, 'goDeals'),
    toView('Clients', 'Everyone you work with', Users, 'goClients'),
    toView('Settings', 'Profile, shortcuts, data, API', Settings2, 'goSettings'),
    ...deals.map((deal): PaletteItem => {
      const next = nextActionLabel(deal)
      return {
        id: `deal-${deal.id}`,
        category: 'Deals',
        title: deal.title,
        subtitle: `${deal.contactName} • ${deal.stage}${next ? ` • ${next}` : ''}`,
        badge: deal.value,
        icon: initial(deal.contactName, 'bg-[#e9f0ff] text-[#266df0]'),
        run: () => go.openDeal(deal),
      }
    }),
    ...clients.map((client): PaletteItem => ({
      id: `client-${client.id}`,
      category: 'Clients',
      title: client.name,
      subtitle: [client.email, client.phone].filter(Boolean).join(' • '),
      icon: initial(client.name, 'bg-[#f0f2f5] text-[#232529]'),
      run: () => go.openClient(client),
    })),
  ]
}

/** Matching items grouped by category: the group with the best match first, and the best match first in each */
export function searchPalette(items: PaletteItem[], query: string, category: Category | null): PaletteItem[] {
  const text = query.trim()
  const prefixed = PREFIXES[text[0]]
  const only = category ?? prefixed
  const term = prefixed ? text.slice(1).trim() : text

  const scored: { item: PaletteItem; score: number }[] = []
  for (const item of items) {
    if (only && item.category !== only) continue
    const score = fuzzyScoreFields(term, [item.title, item.subtitle, item.badge], [1, 0.5, 0.5])
    if (score >= 0) scored.push({ item, score })
  }
  // Without a term every score is 0, which leaves CATEGORIES order
  const best = new Map<Category, number>()
  for (const { item, score } of scored) best.set(item.category, Math.max(score, best.get(item.category) ?? 0))
  return scored
    .sort(
      (a, b) =>
        best.get(b.item.category)! - best.get(a.item.category)! ||
        CATEGORIES.indexOf(a.item.category) - CATEGORIES.indexOf(b.item.category) ||
        b.score - a.score
    )
    .map(({ item }) => item)
}
