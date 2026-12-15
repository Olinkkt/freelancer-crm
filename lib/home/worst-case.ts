// Dev-only stress data for the Home view, picked with ?data=worst|empty|one|many.
import type { Contact, Deal, DeliverableItem, FollowUpItem } from '@/lib/crm-types'
import { formatMoney } from '@/lib/config'
import { getDateString } from '@/lib/date-utils'
import { addDays } from '@/lib/due-date'

export const DATA_MODES = ['worst', 'empty', 'one', 'many'] as const
export type DataMode = (typeof DATA_MODES)[number]

export function readDataMode(): DataMode | null {
  if (process.env.NODE_ENV === 'production') return null
  const value = new URLSearchParams(window.location.search).get('data')
  return DATA_MODES.find((m) => m === value) ?? null
}

const day = (offset: number) => getDateString(addDays(new Date(), offset))
const tasks = (done: number, total: number, blocked = 0): DeliverableItem[] =>
  Array.from({ length: total }, (_, i) => ({
    id: `t${i}`,
    title: `Task ${i + 1}`,
    status: i < done ? 'Done' : 'Pending',
    column: i < done ? 'done' : i < done + blocked ? 'blocked' : 'todo',
  }))

const deal = (id: string, d: Partial<Deal> & Pick<Deal, 'title' | 'contactName' | 'stage'>): Deal => {
  const rawAmount = d.rawAmount ?? 11000
  return { id, next: '', color: 'blue', rawAmount, value: formatMoney(rawAmount, { currencySymbol: 'Kč', locale: 'cs-CZ' }), ...d }
}

const WORST_DEALS: Deal[] = [
  deal('w1', {
    title: 'Complete website redesign and e-shop migration for Oberhauser-Wettstein',
    contactName: 'Aleksandra Wiśniewska-Kowalczyk',
    stage: 'Revisions',
    rawAmount: 12345678.9,
    next: 'Send the revised scope, the second invoice and the hosting handover checklist to Christopher',
    nextDueDate: day(-412),
    deliverables: tasks(12, 137, 24),
    invoices: [{ id: 'i1', type: 'Final', label: 'Final', amount: 1, formattedAmount: '1', percentage: 50, status: 'Overdue' }],
  }),
  deal('w2', { title: 'Web', contactName: 'J', stage: 'Closed', rawAmount: 0, next: 'Call', nextDueDate: day(0) }),
  deal('w3', {
    title: 'IMG_20250914_183022_HDR_portrait_edited_edited_final_v12',
    contactName: 'bartholomew.fitzgerald@northwind-industries-holdings.example.com',
    stage: 'Materials',
    deliverables: [
      { id: 'm1', title: 'Benachrichtigungseinstellungen und Datenschutzerklärung', status: 'Pending', section: 'podklady' },
      { id: 'm2', title: 'https://example.com/workspaces/acme/projects/q3-launch/docs/9f8e7d6c5b4a?tab=comments', status: 'Pending', section: 'podklady' },
      { id: 'm3', title: 'Logo', status: 'Pending', section: 'podklady' },
    ],
  }),
  deal('w4', {
    title: 'Đặng Thị Ngọc Hân — thiết kế lại trang web',
    contactName: 'Đặng Thị Ngọc Hân',
    stage: 'Build',
    waiting: true,
    waitingSince: day(-1),
    deliverables: tasks(1, 1),
  }),
  deal('w5', { title: 'تصميم موقع', contactName: 'نور الهدى عبد الرحمن', stage: 'Deposit', next: '<b>Check</b> &amp; **confirm**', nextDueDate: day(400) }),
  deal('w6', { title: '🦊 Fox rebrand', contactName: '王秀英', stage: 'Handoff', rawAmount: 1 }),
  deal('w7', { title: 'Seán O’Brien-Ó Súilleabháin portfolio', contactName: '  Sam   Lee ', stage: 'Lead' }),
]

const WORST_FOLLOW_UPS: FollowUpItem[] = [
  {
    id: 'f1',
    day: 'Today',
    company: 'Northwind Industries Holdings International, Central European Division',
    action: 'bartholomew.fitzgerald+billing-notifications@northwind-industries-holdings.example.com',
    time: day(-1),
    tone: 'urgent',
  },
  { id: 'f2', day: 'Later', company: 'Jo', action: 'Ping', time: 'whenever they get back from holiday, probably', tone: 'normal' },
]

export function fixture(mode: DataMode): { deals: Deal[]; contacts: Contact[]; followUps: FollowUpItem[]; operatorName: string | null } {
  const none = { deals: [], contacts: [], followUps: [], operatorName: null }
  if (mode === 'empty') return none
  if (mode === 'one') return { ...none, deals: [WORST_DEALS[1]] }
  if (mode === 'many') {
    const deals = Array.from({ length: 1000 }, (_, i) => ({ ...WORST_DEALS[i % WORST_DEALS.length], id: `n${i}` }))
    return { ...none, deals }
  }
  return {
    ...none,
    deals: WORST_DEALS,
    followUps: WORST_FOLLOW_UPS,
    operatorName: 'Bartholomew-Maximilian Fitzgerald',
  }
}
