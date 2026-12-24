import { z } from 'zod'
import { MIN_PASSCODE_LENGTH, isLocale, passcodeProblem } from '@/lib/config'
import { DEAL_STAGES } from '@/lib/crm-types'
import { isTimeZone } from '@/lib/date-utils'

const ContactBackupSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  email: z.string().optional(),
  phone: z.string().nullable().optional(),
  notes: z.string().nullable().optional(),
  deals: z.number().optional(),
  lastTouch: z.string().optional(),
  color: z.string().optional(),
})

/** Stage names from older versions, mapped onto the current pipeline */
const LEGACY_STAGES: Record<string, (typeof DEAL_STAGES)[number]> = {
  Paid: 'Closed',
  Won: 'Closed',
  Discovery: 'Qualified',
  Záloha: 'Deposit',
  Podklady: 'Materials',
  Vady: 'Completed',
  Warranty: 'Completed',
}

/** One checklist item on a deal (stored in the deliverables JSON column) */
export const ChecklistItemSchema = z.object({
  id: z.string().min(1),
  title: z.string().trim().min(1, 'Item cannot be empty').max(200),
  description: z.string().max(10000).optional(),
  status: z.enum(['Pending', 'In Progress', 'Done']),
  column: z.enum(['todo', 'waiting', 'blocked', 'done']).optional(),
  section: z.enum(['podklady', 'deliverables']).optional(),
  clientSignOff: z.boolean().optional(),
  dueDate: z.string().optional(),
})

export const DealStageSchema = z.enum(DEAL_STAGES)

/** One invoice milestone on a deal (stored in the invoices JSON column) */
export const InvoiceSchema = z.object({
  id: z.string().min(1),
  type: z.enum(['Deposit', 'Progress', 'Final']),
  label: z.string().trim().min(1).max(200),
  amount: z.number().min(0),
  formattedAmount: z.string(),
  percentage: z.number().min(0).max(100),
  status: z.enum(['Draft', 'Sent', 'Paid', 'Overdue']),
  dueDate: z.string().optional(),
  paidAt: z.string().optional(),
  paymentLink: z.string().optional(),
})

// Backups may come from an older version, so anything that has a sensible default gets it.
// A task or invoice without the parts the app can't do without refuses the whole file.
const OptionalBackupText = z.string().optional().catch(undefined)

const TaskBackupSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  description: OptionalBackupText,
  status: ChecklistItemSchema.shape.status.catch('Pending'),
  column: ChecklistItemSchema.shape.column.catch(undefined),
  section: ChecklistItemSchema.shape.section.catch(undefined),
  clientSignOff: z.boolean().optional().catch(undefined),
  dueDate: OptionalBackupText,
})

const InvoiceBackupSchema = z.object({
  id: z.string().min(1),
  type: InvoiceSchema.shape.type.catch('Progress'),
  label: z.string().min(1).catch('Invoice'),
  amount: z.number().min(0),
  formattedAmount: z.string().catch(''),
  percentage: z.number().catch(0),
  status: InvoiceSchema.shape.status.catch('Draft'),
  dueDate: OptionalBackupText,
  paidAt: OptionalBackupText,
  paymentLink: OptionalBackupText,
})

export const DealBackupSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  value: z.string().default('0'),
  rawAmount: z.number().nonnegative().optional(),
  stage: z.preprocess((v) => (typeof v === 'string' && LEGACY_STAGES[v]) || v, z.enum(DEAL_STAGES)),
  next: z.string().default(''),
  nextDueDate: z.string().nullable().optional(),
  waiting: z.boolean().optional(),
  waitingSince: z.string().nullable().optional(),
  color: z.string().optional(),
  contactId: z.string().nullable().optional(),
  contactName: z.string().min(1),
  contactEmail: z.string().nullable().optional(),
  notes: z.string().nullable().optional(),
  startDate: z.string().nullable().optional(),
  endDate: z.string().nullable().optional(),
  deliverables: z.array(TaskBackupSchema).nullable().optional(),
  invoices: z.array(InvoiceBackupSchema).nullable().optional(),
  createdAt: z.string().nullable().optional(),
  updatedAt: z.string().nullable().optional(),
})

const FollowUpBackupSchema = z.object({
  id: z.string().min(1),
  dealId: z.string().nullable().optional(),
  day: z.string().optional(),
  company: z.string(),
  action: z.string(),
  time: z.string(),
  tone: z.string().optional(),
  completed: z.boolean().optional(),
})

const WorkspaceSettingsBackupSchema = z.object({
  operatorName: z.string().optional(),
  operatorEmail: z.string().optional(),
  operatorRole: z.string().optional(),
  currency: z.string().optional(),
  currencySymbol: z.string().optional(),
  locale: z
    .string()
    .trim()
    .refine((v) => !v || isLocale(v), 'Unknown locale')
    .transform((v) => v || undefined)
    .optional(),
  isClaimed: z.boolean().optional(),
  // No passcodeHash: a backup file must never change who can unlock the workspace
}).optional()

export const BackupPayloadSchema = z
  .object({
    version: z.string().optional(),
    exportedAt: z.string().optional(),
    contacts: z.array(ContactBackupSchema).optional(),
    deals: z.array(DealBackupSchema).optional(),
    followUps: z.array(FollowUpBackupSchema).optional(),
    settings: WorkspaceSettingsBackupSchema.optional(),
  })
  .refine(
    (data) => {
      const totalItems =
        (data.contacts?.length ?? 0) +
        (data.deals?.length ?? 0) +
        (data.followUps?.length ?? 0)
      return totalItems > 0
    },
    {
      message: 'Cannot restore an empty backup. The backup file contains no workspace data.',
      path: ['backup'],
    }
  )

// -------------------------------------------------------------
// Server action inputs
// -------------------------------------------------------------
// Server actions are plain POST endpoints: TypeScript types don't exist at
// runtime, so the shape is checked here. The limits are looser than the API's
// so records saved by older versions can still be edited.

const ColorInput = z.enum(['blue', 'violet', 'amber', 'green']).catch('blue')
const OptionalText = (max: number) => z.string().max(max).nullish().transform((v) => v ?? undefined)

export const IdInput = z.string().min(1).max(200)

const MAX_NOTES = 200000
export const NotesInput = z.string().max(MAX_NOTES)

export const DealActionSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(300),
  value: z.string().max(100).catch(''),
  rawAmount: z.number().min(0, 'Deal value cannot be negative').default(0),
  stage: z.enum(DEAL_STAGES),
  next: z.string().max(1000).catch(''),
  nextDueDate: OptionalText(100),
  waiting: z.boolean().optional(),
  color: ColorInput,
  contactId: OptionalText(200),
  contactName: z.string().max(300).catch(''),
  contactEmail: OptionalText(320),
  notes: OptionalText(MAX_NOTES),
  startDate: OptionalText(100),
  endDate: OptionalText(100),
  createdAt: OptionalText(100),
  deliverables: z.array(z.record(z.string(), z.unknown())).max(500).optional(),
  invoices: z.array(z.record(z.string(), z.unknown())).max(200).optional(),
})

/** Tasks and invoices have actions of their own, so a form can't overwrite them */
export const DealUpdateActionSchema = DealActionSchema.omit({ createdAt: true, deliverables: true, invoices: true }).extend({
  id: IdInput,
})

const TaskColumn = z.enum(['todo', 'waiting', 'blocked', 'done'])

export const TaskChangeSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('add'), task: ChecklistItemSchema }),
  z.object({
    type: z.literal('edit'),
    id: IdInput,
    title: ChecklistItemSchema.shape.title.optional(),
    description: z.string().max(10000).optional(),
  }),
  z.object({ type: z.literal('move'), id: IdInput, column: TaskColumn, beforeId: IdInput.optional() }),
  z.object({ type: z.literal('delete'), id: IdInput }),
])

const InvoiceFieldsSchema = z.object({
  type: InvoiceSchema.shape.type,
  label: z.string().trim().min(1, 'Label is required').max(200),
  amount: z.number().min(0, 'Amount cannot be negative'),
  status: InvoiceSchema.shape.status,
  dueDate: OptionalText(100),
  paymentLink: OptionalText(2000),
})

export const InvoiceChangeSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('add'), id: IdInput, fields: InvoiceFieldsSchema }),
  z.object({ type: z.literal('edit'), id: IdInput, fields: InvoiceFieldsSchema.partial() }),
  z.object({ type: z.literal('delete'), id: IdInput }),
])

export const ContactActionSchema = z.object({
  name: z.string().trim().min(1, 'Client name is required').max(300),
  email: z.string().trim().max(320).catch(''),
  phone: OptionalText(100),
  notes: OptionalText(50000),
  deals: z.number().catch(0),
  lastTouch: z.string().max(100).catch('Today'),
  color: ColorInput,
})

export const ContactUpdateActionSchema = ContactActionSchema.extend({ id: IdInput })

export const FollowUpActionSchema = z.object({
  id: IdInput,
  day: z.string().max(100).catch('Today'),
  company: z.string().max(300),
  action: z.string().trim().min(1, 'Follow-up cannot be empty').max(1000),
  time: z.string().max(100).catch(''),
  tone: z.enum(['urgent', 'normal']).catch('normal'),
  completed: z.boolean().optional(),
})

const SettingsText = (max: number) => z.string().trim().max(max)
const Locale = SettingsText(35).refine(isLocale, 'Unknown locale')

const NewPasscode = z.string().max(500).refine((v) => !passcodeProblem(v), `Use at least ${MIN_PASSCODE_LENGTH} characters for the passcode`)

export const ClaimWorkspaceSchema = z.object({
  operatorName: SettingsText(200).min(1, 'Name is required'),
  operatorEmail: SettingsText(320).min(1, 'Email is required'),
  operatorRole: SettingsText(200).optional(),
  currency: SettingsText(10).min(1, 'Currency is required'),
  currencySymbol: SettingsText(10).min(1, 'Currency symbol is required'),
  locale: Locale,
  passcode: NewPasscode.optional(),
  setupToken: z.string().max(500).optional(),
})

export const UpdateSettingsSchema = ClaimWorkspaceSchema.omit({ passcode: true, setupToken: true })
  .partial()
  .extend({
    newPasscode: NewPasscode.optional(),
    timeZone: z.string().max(100).refine(isTimeZone, 'Unknown time zone').optional(),
  })

/** Checks a server action's input and reports the first problem in plain words */
export function parseInput<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const result = schema.safeParse(input)
  if (result.success) return result.data
  const issue = result.error.issues[0]
  const field = issue?.path.join('.')
  throw new Error(field ? `${field}: ${issue.message}` : issue?.message || 'Invalid input')
}

/** parseInput for a change to something that exists: a field that wasn't sent stays out, so its default can't overwrite */
export function parsePatch<S extends z.ZodObject>(schema: S, input: { id: string }): Partial<z.output<S>> & { id: string } {
  const shape = schema.shape as Record<string, z.ZodType>
  const sent = Object.keys(input).filter((key) => key in shape)
  const fields = z.object(Object.fromEntries(sent.map((key) => [key, shape[key]])))
  return parseInput(fields, input) as Partial<z.output<S>> & { id: string }
}
