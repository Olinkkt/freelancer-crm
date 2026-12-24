import { z } from 'zod'
import * as repo from '@/lib/db/repository'
import { type Contact, type Deal, type DeliverableItem, type InvoiceMilestone } from '@/lib/crm-types'
import { OPERATOR_CONFIG } from '@/lib/config'
import { normalizeDueDate } from '@/lib/due-date'
import { type TodayItem } from '@/lib/home/today'
import { ApiError, notFound } from '../errors'
import { type OperationContext } from '../registry'

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v))

export async function moneySettings() {
  return (await repo.getWorkspaceSettings()) ?? OPERATOR_CONFIG
}

export function parseDue(input: string | undefined | null, today: Date, field = 'nextDueDate'): string | undefined {
  if (input === undefined || input === null || input === '') return undefined
  const iso = normalizeDueDate(input, today)
  if (!iso) {
    throw new ApiError('validation_failed', `Could not understand the date "${input}"`, {
      field,
      hint: 'Use an ISO date like 2026-11-20, or "today", "tomorrow", "in 3 days", "friday".',
    })
  }
  return iso
}

/** GTD rule: every deal has a next action with a due date, or is waiting on the client */
export function assertNextActionRule(deal: Deal) {
  if (deal.stage === 'Completed' || deal.waiting) return
  if (!deal.next?.trim()) {
    throw new ApiError('validation_failed', 'Every deal needs a next action', {
      field: 'next',
      hint: 'Pass next (what you do next) and nextDueDate, or set waiting: true if the client owes you something.',
    })
  }
  if (!deal.nextDueDate) {
    throw new ApiError('validation_failed', `The next action "${deal.next}" needs a due date`, {
      field: 'nextDueDate',
      hint: 'Pass nextDueDate, e.g. "2026-11-20" or "tomorrow".',
    })
  }
}

const FIND_DEAL_HINT = 'Call search or list_deals to find the deal id. Writes need the exact id.'

/** Writes need the exact id; reads also accept a title or slug */
export async function loadDeal(id: string, exact: boolean): Promise<Deal> {
  const deal = await repo.getDealById(id)
  if (!deal || (exact && deal.id !== id)) {
    throw notFound('Deal', id, FIND_DEAL_HINT)
  }
  return deal
}

export async function loadClient(id: string): Promise<Contact> {
  const { contacts } = await repo.getWorkspaceData()
  const client = contacts.find((c) => c.id === id)
  if (!client) throw notFound('Client', id, 'Call search or list_clients to find the client id.')
  return client
}

/**
 * Apply a change to a deal, enforce the rules, save it (unless dry run) and record
 * before/after for the audit log. `change` may edit the deal it is given.
 */
export async function mutateDeal(
  ctx: OperationContext,
  id: string,
  change: (deal: Deal) => Deal | Promise<Deal>,
  opts: { checkNextAction?: boolean } = {}
): Promise<Deal> {
  const apply = async (deal: Deal) => {
    const next = await change(deal)
    if (opts.checkNextAction) assertNextActionRule(next)
    return next
  }
  if (ctx.dryRun) {
    const before = await loadDeal(id, true)
    const after = await apply(clone(before))
    ctx.record({ entityType: 'deal', entityId: id, before, after })
    return after
  }

  const saved = await repo.changeDeal(id, apply)
  if (!saved) throw notFound('Deal', id, FIND_DEAL_HINT)
  ctx.record({ entityType: 'deal', entityId: id, ...saved })
  return saved.after
}

export function findTask(deal: Deal, taskId: string): DeliverableItem {
  const task = (deal.deliverables ?? []).find((t) => t.id === taskId)
  if (!task) throw notFound('Task', taskId, 'Call get_deal to see the deal\'s tasks and their ids.')
  return task
}

export function findInvoice(deal: Deal, invoiceId: string): InvoiceMilestone {
  const inv = (deal.invoices ?? []).find((i) => i.id === invoiceId)
  if (!inv) throw notFound('Invoice', invoiceId, 'Call get_deal to see the deal\'s invoices and their ids.')
  return inv
}

const encodeCursor = (offset: number) => Buffer.from(JSON.stringify({ o: offset })).toString('base64url')
function decodeCursor(cursor?: string): number {
  if (!cursor) return 0
  try {
    const { o } = JSON.parse(Buffer.from(cursor, 'base64url').toString())
    if (Number.isInteger(o) && o >= 0) return o
  } catch {}
  throw new ApiError('validation_failed', 'Invalid cursor', { field: 'cursor', hint: 'Pass nextCursor from the previous page unchanged.' })
}

export function paginate<T>(items: T[], limit: number, cursor?: string) {
  const offset = decodeCursor(cursor)
  const slice = items.slice(offset, offset + limit)
  return { items: slice, nextCursor: offset + limit < items.length ? encodeCursor(offset + limit) : null }
}

const ISO_TIME = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?)?$/i

/** Milliseconds of an ISO date or timestamp (UTC unless it names a zone); NaN for anything else */
export function timestampMs(value: string): number {
  if (!ISO_TIME.test(value)) return NaN
  return Date.parse(/T[\d:.]+$/i.test(value) ? `${value}Z` : value)
}

export const Limit = (def: number, max: number) => z.number().int().min(1).max(max).optional().default(def).describe(`Page size (default ${def}, max ${max})`)
export const Cursor = z.string().optional().describe('Opaque cursor from the previous page')

export const DealId = z.string().min(1).describe('Deal id (from search, list_deals or get_today)')
export const DealIdOrName = z.string().min(1).describe('Deal id; title or slug also works')

export function todayEntry(item: TodayItem, today: Date) {
  if (item.kind === 'deal') {
    return {
      kind: 'deal' as const,
      id: item.deal.id,
      title: item.title,
      detail: item.detail,
      tone: item.tone,
      dealId: item.deal.id,
      dueDate: item.deal.nextDueDate,
    }
  }
  return {
    kind: 'followUp' as const,
    id: item.followUp.id,
    title: item.title,
    detail: item.detail,
    tone: item.tone,
    dueDate: normalizeDueDate(item.followUp.time, today) ?? undefined,
  }
}
