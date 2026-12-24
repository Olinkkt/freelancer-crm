import { z } from 'zod'
import * as repo from '@/lib/db/repository'
import {
  ACTIVE_PROJECT_STAGES,
  BOARD_COLUMNS,
  DEAL_STAGES,
  DEAL_STAGE_HINTS,
  OPEN_DEAL_STAGES,
  isPmStage,
} from '@/lib/crm-types'
import { OPERATOR_CONFIG } from '@/lib/config'
import { getDateString } from '@/lib/date-utils'
import { fuzzyScoreFields } from '@/lib/fuzzy'
import { buildToday, buildUpcoming } from '@/lib/home/today'
import { buildProjects } from '@/lib/home/projects'
import { notFound } from '../errors'
import { defineOperation } from '../registry'
import {
  ClientSchema,
  DealSchema,
  FollowUpSchema,
  ProjectsSchema,
  SearchResultSchema,
  StageSchema,
  TodaySchema,
  WorkspaceSchema,
  page,
} from '../schemas'
import { loadDeal, paginate, timestampMs, Limit, Cursor, DealIdOrName, todayEntry } from './helpers'

export const getWorkspace = defineOperation({
  name: 'get_workspace',
  title: 'Get workspace',
  description:
    'Workspace currency, locale, the pipeline stages with their meaning, task board columns and headline counts. Call once at the start of a session to learn the vocabulary.',
  scope: 'read',
  idempotent: true,
  http: { method: 'GET', path: '/workspace' },
  input: z.object({}),
  output: WorkspaceSchema,
  async handler() {
    const { deals, contacts, settings } = await repo.getWorkspaceData()
    const s = settings ?? { ...OPERATOR_CONFIG, operatorName: OPERATOR_CONFIG.name }
    return {
      operatorName: settings?.operatorName ?? OPERATOR_CONFIG.name,
      currency: s.currency,
      currencySymbol: s.currencySymbol,
      locale: s.locale,
      stages: DEAL_STAGES.map((name) => ({
        name,
        side: OPEN_DEAL_STAGES.includes(name) ? ('crm' as const) : ('pm' as const),
        meaning: DEAL_STAGE_HINTS[name],
      })),
      boardColumns: BOARD_COLUMNS.map((c) => ({ id: c.id, label: c.label })),
      counts: {
        deals: deals.length,
        openDeals: deals.filter((d) => OPEN_DEAL_STAGES.includes(d.stage)).length,
        activeProjects: deals.filter((d) => ACTIVE_PROJECT_STAGES.includes(d.stage)).length,
        clients: contacts.length,
        waiting: deals.filter((d) => d.waiting).length,
      },
    }
  },
})

export const getToday = defineOperation({
  name: 'get_today',
  title: 'What to do today',
  description:
    'The operator\'s action list, same as the Home screen: due (next actions and follow-ups due today or overdue), waiting (on the client), needsYou (deals missing a next action or date), and upcoming. Start here for "what should I do", daily reviews and triage.',
  scope: 'read',
  idempotent: true,
  http: { method: 'GET', path: '/today' },
  input: z.object({}),
  output: TodaySchema,
  async handler(_input, { today: now }) {
    const { deals, followUps } = await repo.getWorkspaceData()
    const groups = buildToday(deals, followUps, now)
    const upcoming = buildUpcoming(deals, now).slice(0, 10)
    return {
      date: getDateString(now),
      due: groups.due.map((item) => todayEntry(item, now)),
      waiting: groups.waiting.map((item) => todayEntry(item, now)),
      needsYou: groups.needsYou.map((item) => todayEntry(item, now)),
      upcoming: upcoming.map((d) => ({
        kind: 'deal' as const,
        id: d.id,
        title: d.next,
        detail: `${d.title} · ${d.stage}`,
        tone: 'muted' as const,
        dealId: d.id,
        dueDate: d.nextDueDate,
      })),
    }
  },
})

export const getProjectsOverview = defineOperation({
  name: 'get_projects_overview',
  title: 'Projects overview',
  description:
    'Projects being delivered (stages Closed to Revisions), needs-attention first: blocked tasks, overdue invoices, late, then on track, waiting on client last. Use for status reports and weekly reviews. Not for leads; use list_deals for those.',
  scope: 'read',
  idempotent: true,
  http: { method: 'GET', path: '/projects' },
  input: z.object({}),
  output: ProjectsSchema,
  async handler(_input, { today }) {
    const { deals } = await repo.getWorkspaceData()
    return {
      projects: buildProjects(deals, today).map((r) => ({
        dealId: r.deal.id,
        title: r.deal.title,
        client: r.deal.contactName,
        stage: r.deal.stage,
        stageIndex: r.stageIndex,
        tasksDone: r.tasksDone,
        tasksTotal: r.tasksTotal,
        flag: r.flag,
        flagLabel: r.flagLabel,
        due: r.due,
        next: r.deal.waiting ? '' : r.deal.next,
        value: r.deal.value,
      })),
    }
  },
})

export const search = defineOperation({
  name: 'search',
  title: 'Search deals and clients',
  description:
    'Fuzzy search across deal titles, client names, emails and next actions. Use it to resolve a name the user mentions ("the Novák website") to an id before any write. If several results fit, ask the user which one.',
  scope: 'read',
  idempotent: true,
  http: { method: 'GET', path: '/search' },
  input: z.object({
    q: z.string().trim().min(1).max(200).describe('Search text'),
    limit: Limit(10, 50),
  }),
  output: SearchResultSchema,
  example: { q: 'novak web' },
  async handler({ q, limit }) {
    const { deals, contacts } = await repo.getWorkspaceData()
    const results = [
      ...deals.map((d) => ({
        type: 'deal' as const,
        id: d.id,
        title: d.title,
        subtitle: `${d.contactName} · ${d.stage}${d.waiting ? ' · waiting' : d.next ? ` · next: ${d.next}` : ''}`,
        score: fuzzyScoreFields(q, [d.title, d.contactName, d.next, d.contactEmail], [1.2, 1, 0.6, 0.6]),
      })),
      ...contacts.map((c) => ({
        type: 'client' as const,
        id: c.id,
        title: c.name,
        subtitle: [c.email, `${c.deals} deal${c.deals === 1 ? '' : 's'}`].filter(Boolean).join(' · '),
        score: fuzzyScoreFields(q, [c.name, c.email], [1.1, 0.8]),
      })),
    ]
      .filter((r) => r.score >= 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
    return { results }
  },
})

export const listDeals = defineOperation({
  name: 'list_deals',
  title: 'List deals',
  description:
    'Deals, newest first, with optional filters. Filter by stage (one or several), waiting, client, or updatedSince to sync changes. For "what is due" use get_today instead.',
  scope: 'read',
  idempotent: true,
  http: { method: 'GET', path: '/deals' },
  input: z.object({
    stage: z.array(StageSchema).optional().describe('Only these stages (REST: comma-separated)'),
    side: z.enum(['crm', 'pm']).optional().describe('crm = Lead/Qualified/Proposal, pm = Closed and after'),
    waiting: z.boolean().optional(),
    contactId: z.string().optional().describe('Only deals of this client'),
    updatedSince: z
      .string()
      .refine((v) => !Number.isNaN(timestampMs(v)), 'Use an ISO timestamp like 2026-11-20T09:30:00Z (in a URL, write + as %2B)')
      .optional()
      .describe('ISO timestamp (UTC unless it has an offset); only deals changed after it'),
    limit: Limit(50, 200),
    cursor: Cursor,
  }),
  output: page(DealSchema),
  async handler(input) {
    let { deals } = await repo.getWorkspaceData()
    if (input.stage?.length) deals = deals.filter((d) => input.stage!.includes(d.stage))
    if (input.side) deals = deals.filter((d) => (input.side === 'pm') === isPmStage(d.stage))
    if (input.waiting !== undefined) deals = deals.filter((d) => !!d.waiting === input.waiting)
    if (input.contactId) deals = deals.filter((d) => d.contactId === input.contactId)
    if (input.updatedSince) {
      const since = timestampMs(input.updatedSince)
      // A deal without a readable time is sent rather than silently missed
      deals = deals.filter((d) => !(timestampMs(d.updatedAt ?? d.createdAt ?? '') <= since))
    }
    return paginate(deals, input.limit, input.cursor)
  },
})

export const getDeal = defineOperation({
  name: 'get_deal',
  title: 'Get a deal',
  description: 'One deal with everything on it: next action, notes, tasks and client materials (deliverables), invoices.',
  scope: 'read',
  idempotent: true,
  http: { method: 'GET', path: '/deals/{id}' },
  input: z.object({ id: DealIdOrName }),
  output: DealSchema,
  async handler({ id }) {
    return loadDeal(id, false)
  },
})

export const listClients = defineOperation({
  name: 'list_clients',
  title: 'List clients',
  description: 'Clients (people) alphabetically, optionally filtered by a search term. Clients are people; there are no companies.',
  scope: 'read',
  idempotent: true,
  http: { method: 'GET', path: '/clients' },
  input: z.object({
    q: z.string().trim().max(200).optional().describe('Filter by name or email'),
    limit: Limit(50, 200),
    cursor: Cursor,
  }),
  output: page(ClientSchema),
  async handler({ q, limit, cursor }) {
    let { contacts } = await repo.getWorkspaceData()
    if (q) contacts = contacts.filter((c) => fuzzyScoreFields(q, [c.name, c.email], [1, 1]) >= 0)
    return paginate(contacts, limit, cursor)
  },
})

export const getClient = defineOperation({
  name: 'get_client',
  title: 'Get a client',
  description: 'One client with all their deals. Use it to see a client\'s full history before writing to them or creating another deal.',
  scope: 'read',
  idempotent: true,
  http: { method: 'GET', path: '/clients/{id}' },
  input: z.object({ id: z.string().min(1).describe('Client id') }),
  output: z.object({ client: ClientSchema, deals: z.array(DealSchema) }),
  async handler({ id }) {
    const { contacts, deals } = await repo.getWorkspaceData()
    const client = contacts.find((c) => c.id === id)
    if (!client) throw notFound('Client', id)
    return { client, deals: deals.filter((d) => d.contactId === id) }
  },
})

export const listFollowUps = defineOperation({
  name: 'list_follow_ups',
  title: 'List follow-ups',
  description: 'Standalone follow-up reminders. Most work lives in deal next actions; prefer get_today.',
  scope: 'read',
  idempotent: true,
  mcp: false,
  http: { method: 'GET', path: '/follow-ups' },
  input: z.object({ completed: z.boolean().optional() }),
  output: z.object({ items: z.array(FollowUpSchema) }),
  async handler({ completed }) {
    const { followUps } = await repo.getWorkspaceData()
    return { items: completed === undefined ? followUps : followUps.filter((f) => !!f.completed === completed) }
  },
})
