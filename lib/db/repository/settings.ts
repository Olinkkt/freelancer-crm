import crypto from 'crypto'
import type { Selectable, Transaction } from 'kysely'
import { db } from '../client'
import { ensureDbInitialized } from '../init'
import type { Database } from '../schema'
import { formatMoney, usableLocale } from '@/lib/config'
import { InvoiceMilestone, WorkspaceSettings } from '@/lib/crm-types'
import { parseList } from './shared'

// -------------------------------------------------------------
// WORKSPACE SETTINGS & FIRST-RUN CLAIM
// -------------------------------------------------------------

/** Settings as the browser may see them: no passcode hash, no feed token */
export function mapSettingsRow(row: Selectable<Database['workspace_settings']>): WorkspaceSettings {
  return {
    operatorName: row.operator_name,
    operatorEmail: row.operator_email,
    operatorRole: row.operator_role,
    currency: row.currency,
    currencySymbol: row.currency_symbol,
    locale: usableLocale(row.locale),
    timeZone: row.time_zone ?? undefined,
    isClaimed: Boolean(row.is_claimed),
    updatedAt: row.updated_at,
  }
}

/** Server only: includes the passcode hash and the calendar feed token */
export type StoredSettings = WorkspaceSettings & { passcodeHash: string | null; calendarFeedToken?: string }

const selectCurrent = () =>
  db.selectFrom('workspace_settings').selectAll().where('id', '=', 'current').executeTakeFirst()

export async function getWorkspaceSettings(): Promise<StoredSettings | null> {
  await ensureDbInitialized()
  const row = await selectCurrent().catch(async (err: unknown) => {
    // The database file was replaced while the server was running
    if (!String(err).includes('no such table: workspace_settings')) throw err
    await ensureDbInitialized(true)
    return selectCurrent()
  })
  if (!row) return null
  return {
    ...mapSettingsRow(row),
    passcodeHash: row.passcode_hash ?? null,
    calendarFeedToken: row.calendar_feed_token || undefined,
  }
}

interface ClaimParams {
  operatorName: string
  operatorEmail: string
  operatorRole?: string
  currency: string
  currencySymbol: string
  locale: string
  passcodeHash?: string
}

export async function claimWorkspace(params: ClaimParams): Promise<WorkspaceSettings> {
  const existing = await getWorkspaceSettings()
  if (existing?.isClaimed) {
    throw new Error('Workspace is already claimed and initialized.')
  }
  return db.transaction().execute((trx) => insertSettings(trx, params))
}

/** claimWorkspace inside a transaction, for a workspace known to be unclaimed */
export async function insertSettings(trx: Transaction<Database>, params: ClaimParams): Promise<WorkspaceSettings> {
  const now = new Date().toISOString()
  const row = {
    id: 'current',
    operator_name: params.operatorName.trim(),
    operator_email: params.operatorEmail.trim(),
    operator_role: params.operatorRole?.trim() || '',
    currency: params.currency.trim(),
    currency_symbol: params.currencySymbol.trim(),
    locale: params.locale.trim(),
    passcode_hash: params.passcodeHash || null,
    is_claimed: 1,
    created_at: now,
    updated_at: now,
  }
  await trx.deleteFrom('workspace_settings').where('id', '=', 'current').execute()
  await trx.insertInto('workspace_settings').values(row).execute()
  return mapSettingsRow({ ...row, calendar_feed_token: null, time_zone: null })
}

interface SettingsChange {
  operatorName?: string
  operatorEmail?: string
  operatorRole?: string
  currency?: string
  currencySymbol?: string
  locale?: string
  timeZone?: string
  passcodeHash?: string
}

export async function updateWorkspaceSettings(params: SettingsChange): Promise<WorkspaceSettings> {
  await ensureDbInitialized()
  return db.transaction().execute((trx) => changeSettings(trx, params))
}

/** updateWorkspaceSettings inside a transaction */
export async function changeSettings(trx: Transaction<Database>, params: SettingsChange): Promise<WorkspaceSettings> {
  // Kysely leaves out undefined values, so only the given fields change
  const updated = await trx
    .updateTable('workspace_settings')
    .set({
      operator_name: params.operatorName?.trim(),
      operator_email: params.operatorEmail?.trim(),
      operator_role: params.operatorRole?.trim(),
      currency: params.currency?.trim(),
      currency_symbol: params.currencySymbol?.trim(),
      locale: params.locale?.trim(),
      time_zone: params.timeZone,
      passcode_hash: params.passcodeHash || undefined,
      updated_at: new Date().toISOString(),
    })
    .where('id', '=', 'current')
    .returningAll()
    .executeTakeFirst()
  if (!updated) throw new Error(NOT_CLAIMED)
  if (params.currency || params.currencySymbol || params.locale) await reformatAmounts(trx, mapSettingsRow(updated))
  return mapSettingsRow(updated)
}

/** Deals and invoices store their amount as text too: write it again in the new currency and number format */
async function reformatAmounts(trx: Transaction<Database>, settings: WorkspaceSettings): Promise<void> {
  const rows = await trx.selectFrom('deals').select(['id', 'value', 'raw_amount', 'invoices']).execute()
  for (const row of rows) {
    const amount = Number(row.raw_amount) || 0
    // Old rows may hold an amount only as text
    const value = amount || !/[1-9]/.test(row.value) ? formatMoney(amount, settings) : row.value
    const invoices = parseList<InvoiceMilestone>(row.invoices).map((i) => ({
      ...i,
      formattedAmount: formatMoney(i.amount, settings),
    }))
    const text = invoices.length ? JSON.stringify(invoices) : row.invoices
    if (value === row.value && text === row.invoices) continue
    await trx.updateTable('deals').set({ value, invoices: text }).where('id', '=', row.id).execute()
  }
}

const NOT_CLAIMED = 'Finish setting up the workspace first.'

/** The current calendar feed token; the first call creates one */
export async function getOrCreateCalendarFeedToken(): Promise<string> {
  const settings = await getWorkspaceSettings()
  return settings?.calendarFeedToken ?? regenerateCalendarFeedToken()
}

/** Replaces the calendar feed token, so the old feed URL stops working */
export async function regenerateCalendarFeedToken(): Promise<string> {
  await ensureDbInitialized()
  const token = crypto.randomBytes(24).toString('hex')
  const result = await db
    .updateTable('workspace_settings')
    .set({ calendar_feed_token: token, updated_at: new Date().toISOString() })
    .where('id', '=', 'current')
    .executeTakeFirst()
  if (!Number(result.numUpdatedRows)) throw new Error(NOT_CLAIMED)
  return token
}
