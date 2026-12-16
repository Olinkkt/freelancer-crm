import { db } from '../client'
import { ensureDbInitialized } from '../init'
import { WorkspaceSettings } from '@/lib/crm-types'

// -------------------------------------------------------------
// WORKSPACE SETTINGS & FIRST-RUN CLAIM
// -------------------------------------------------------------
export async function getWorkspaceSettings(): Promise<(WorkspaceSettings & { passcodeHash?: string | null }) | null> {
  await ensureDbInitialized()
  try {
    const row = await db.selectFrom('workspace_settings').selectAll().where('id', '=', 'current').executeTakeFirst()

    if (!row) return null

    return {
      operatorName: row.operator_name,
      operatorEmail: row.operator_email,
      operatorRole: row.operator_role,
      currency: row.currency,
      currencySymbol: row.currency_symbol,
      locale: row.locale,
      isClaimed: Boolean(row.is_claimed),
      passcodeHash: row.passcode_hash,
      calendarFeedToken: row.calendar_feed_token || undefined,
      updatedAt: row.updated_at,
    }
  } catch (err: unknown) {
    const errorMsg = String(err)
    if (errorMsg.includes('no such table: workspace_settings')) {
      await ensureDbInitialized(true)
      const row = await db.selectFrom('workspace_settings').selectAll().where('id', '=', 'current').executeTakeFirst()

      if (!row) return null

      return {
        operatorName: row.operator_name,
        operatorEmail: row.operator_email,
        operatorRole: row.operator_role,
        currency: row.currency,
        currencySymbol: row.currency_symbol,
        locale: row.locale,
        isClaimed: Boolean(row.is_claimed),
        passcodeHash: row.passcode_hash,
        calendarFeedToken: row.calendar_feed_token || undefined,
        updatedAt: row.updated_at,
      }
    }
    throw err
  }
}

export async function claimWorkspace(params: {
  operatorName: string
  operatorEmail: string
  operatorRole?: string
  currency: string
  currencySymbol: string
  locale: string
  passcodeHash?: string
}): Promise<WorkspaceSettings> {
  await ensureDbInitialized()
  const now = new Date().toISOString()
  const existing = await getWorkspaceSettings()

  if (existing && existing.isClaimed) {
    throw new Error('Workspace is already claimed and initialized.')
  }

  await db.transaction().execute(async (trx) => {
    await trx.deleteFrom('workspace_settings').where('id', '=', 'current').execute()

    await trx
      .insertInto('workspace_settings')
      .values({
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
      })
      .execute()
  })

  return {
    operatorName: params.operatorName.trim(),
    operatorEmail: params.operatorEmail.trim(),
    operatorRole: params.operatorRole?.trim() || '',
    currency: params.currency.trim(),
    currencySymbol: params.currencySymbol.trim(),
    locale: params.locale.trim(),
    isClaimed: true,
    updatedAt: now,
  }
}

export async function updateWorkspaceSettings(params: {
  operatorName?: string
  operatorEmail?: string
  operatorRole?: string
  currency?: string
  currencySymbol?: string
  locale?: string
  passcodeHash?: string
}): Promise<WorkspaceSettings> {
  await ensureDbInitialized()
  const now = new Date().toISOString()
  const existing = await getWorkspaceSettings()

  if (!existing) {
    // If not existing, insert as initial
    return claimWorkspace({
      operatorName: params.operatorName || 'Alex Rivera',
      operatorEmail: params.operatorEmail || 'alex@example.com',
      operatorRole: params.operatorRole || 'Full-Stack & Product Engineer',
      currency: params.currency || 'USD',
      currencySymbol: params.currencySymbol || '$',
      locale: params.locale || 'en-US',
      passcodeHash: params.passcodeHash,
    })
  }

  const newName = params.operatorName !== undefined ? params.operatorName.trim() : existing.operatorName
  const newEmail = params.operatorEmail !== undefined ? params.operatorEmail.trim() : existing.operatorEmail
  const newRole = params.operatorRole !== undefined ? params.operatorRole.trim() : existing.operatorRole
  const newCurrency = params.currency !== undefined ? params.currency.trim() : existing.currency
  const newSymbol = params.currencySymbol !== undefined ? params.currencySymbol.trim() : existing.currencySymbol
  const newLocale = params.locale !== undefined ? params.locale.trim() : existing.locale

  await db
    .updateTable('workspace_settings')
    .set({
      operator_name: newName,
      operator_email: newEmail,
      operator_role: newRole,
      currency: newCurrency,
      currency_symbol: newSymbol,
      locale: newLocale,
      ...(params.passcodeHash ? { passcode_hash: params.passcodeHash } : {}),
      updated_at: now,
    })
    .where('id', '=', 'current')
    .execute()

  return {
    operatorName: newName,
    operatorEmail: newEmail,
    operatorRole: newRole,
    currency: newCurrency,
    currencySymbol: newSymbol,
    locale: newLocale,
    isClaimed: true,
    calendarFeedToken: existing.calendarFeedToken,
    updatedAt: now,
  }
}

/**
 * Retrieves the current calendar feed token, automatically generating and persisting one if missing.
 */
export async function getOrCreateCalendarFeedToken(): Promise<string> {
  await ensureDbInitialized()
  const settings = await getWorkspaceSettings()
  if (settings && settings.calendarFeedToken) {
    return settings.calendarFeedToken
  }

  const crypto = await import('crypto')
  const token = crypto.randomBytes(24).toString('hex')
  const now = new Date().toISOString()

  if (settings) {
    await db
      .updateTable('workspace_settings')
      .set({
        calendar_feed_token: token,
        updated_at: now,
      })
      .where('id', '=', 'current')
      .execute()
  } else {
    await claimWorkspace({
      operatorName: 'Alex Rivera',
      operatorEmail: 'alex@example.com',
      currency: 'USD',
      currencySymbol: '$',
      locale: 'en-US',
    })
    await db
      .updateTable('workspace_settings')
      .set({
        calendar_feed_token: token,
        updated_at: now,
      })
      .where('id', '=', 'current')
      .execute()
  }

  return token
}

/**
 * Regenerates a new random calendar feed token, revoking any previous subscriber access.
 */
export async function regenerateCalendarFeedToken(): Promise<string> {
  await ensureDbInitialized()
  const crypto = await import('crypto')
  const token = crypto.randomBytes(24).toString('hex')
  const now = new Date().toISOString()

  const existing = await getWorkspaceSettings()
  if (!existing) {
    await claimWorkspace({
      operatorName: 'Alex Rivera',
      operatorEmail: 'alex@example.com',
      currency: 'USD',
      currencySymbol: '$',
      locale: 'en-US',
    })
  }

  await db
    .updateTable('workspace_settings')
    .set({
      calendar_feed_token: token,
      updated_at: now,
    })
    .where('id', '=', 'current')
    .execute()

  return token
}
