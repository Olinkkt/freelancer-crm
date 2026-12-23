'use server'

import {
  isAuthRequired,
  checkIsAuthenticated,
  matchesAuthSecret,
  hashPasscode,
  isLegacyPasscodeHash,
  verifyPasscode,
  setOperatorSession,
  clearOperatorSession,
} from '@/lib/auth/session'
import {
  getWorkspaceSettings,
  claimWorkspace,
  updateWorkspaceSettings,
} from '@/lib/db/repository'
import { WorkspaceSettings } from '@/lib/crm-types'
import { sanitizeErrorMessage } from '@/lib/errors'
import { actionOrigin, isLoopbackOrigin } from '@/lib/public-origin'
import { ClaimWorkspaceSchema, UpdateSettingsSchema, parseInput } from '@/lib/validations'
import type { z } from 'zod'
import { headers } from 'next/headers'
import { clientAddress, loginRetryAfter, recordLoginFailure, recordLoginSuccess } from '@/lib/auth/login-throttle'

/** Who is trying to log in, for the attempt limit */
async function loginClient(): Promise<string> {
  try {
    return clientAddress(await headers())
  } catch {
    // Outside a request (tests, scripts)
    return 'local'
  }
}

export async function getAuthStatus(): Promise<{
  required: boolean
  authenticated: boolean
  isSetupComplete: boolean
  envAuthRequired: boolean
  /** Opened from another device, or meant to be (PUBLIC_URL), with nothing asking who it is */
  openToNetwork: boolean
  /** Shown on the passcode screen, so it is sent even before signing in */
  operatorName?: string
  /** Only once signed in */
  settings?: WorkspaceSettings
}> {
  const stored = await getWorkspaceSettings()
  const envAuthRequired = isAuthRequired()
  // Auth is required if AUTH_SECRET is set OR if the workspace has a passcode
  const required = envAuthRequired || Boolean(stored?.passcodeHash)
  const authenticated = required ? await checkIsAuthenticated() : true

  let settings: WorkspaceSettings | undefined
  if (stored && authenticated) {
    const { passcodeHash: _hash, calendarFeedToken: _token, ...visible } = stored
    settings = visible
  }

  return {
    required,
    authenticated,
    isSetupComplete: Boolean(stored?.isClaimed),
    envAuthRequired,
    openToNetwork: !required && !isLoopbackOrigin(await actionOrigin()),
    operatorName: stored?.operatorName,
    settings,
  }
}

type SettingsResult = { success: boolean; settings?: WorkspaceSettings; error?: string }

const hashIfGiven = (passcode?: string) => (passcode?.trim() ? hashPasscode(passcode) : undefined)

export async function claimWorkspaceAction(params: z.input<typeof ClaimWorkspaceSchema>): Promise<SettingsResult> {
  try {
    const existing = await getWorkspaceSettings()
    if (existing?.isClaimed) {
      return { success: false, error: 'Workspace is already claimed.' }
    }

    const { passcode, setupToken, ...profile } = parseInput(ClaimWorkspaceSchema, params)
    // With AUTH_SECRET set, only someone who knows it may claim the workspace
    if (isAuthRequired() && !matchesAuthSecret(setupToken ?? '')) {
      return {
        success: false,
        error: 'Unauthorized: Valid setup token (AUTH_SECRET) required to claim this workspace.',
      }
    }

    const settings = await claimWorkspace({ ...profile, passcodeHash: hashIfGiven(passcode) })
    // Signs the claimant in; does nothing while the workspace has no gate
    await setOperatorSession()
    return { success: true, settings }
  } catch (err) {
    return { success: false, error: sanitizeErrorMessage(err, 'Failed to claim workspace') }
  }
}

export async function updateWorkspaceSettingsAction(
  params: z.input<typeof UpdateSettingsSchema>
): Promise<SettingsResult> {
  if (!(await checkIsAuthenticated())) {
    return { success: false, error: 'Unauthorized: You must be logged in to update workspace settings.' }
  }

  try {
    const { newPasscode, ...profile } = parseInput(UpdateSettingsSchema, params)
    const passcodeHash = hashIfGiven(newPasscode)
    const settings = await updateWorkspaceSettings({ ...profile, passcodeHash })
    // Changing the passcode ends every session, this one included
    if (passcodeHash) await setOperatorSession()
    return { success: true, settings }
  } catch (err) {
    return { success: false, error: sanitizeErrorMessage(err, 'Failed to update settings') }
  }
}

export async function loginOperator(passcode: string): Promise<{ success: boolean; error?: string }> {
  const settings = await getWorkspaceSettings()
  const envAuthRequired = isAuthRequired()

  if (!envAuthRequired && !settings?.passcodeHash) {
    return { success: true }
  }

  const client = await loginClient()
  const wait = loginRetryAfter(client)
  if (wait > 0) {
    const when = wait >= 90 ? `${Math.ceil(wait / 60)} minutes` : `${wait} seconds`
    return { success: false, error: `Too many wrong passcodes. Try again in ${when}.` }
  }

  // The DB passcode if one is set, or AUTH_SECRET
  const viaPasscode = verifyPasscode(passcode, settings?.passcodeHash)
  if (viaPasscode || matchesAuthSecret(passcode)) {
    recordLoginSuccess(client)
    // Early versions stored unsalted SHA-256; store scrypt from now on
    if (viaPasscode && settings?.passcodeHash && isLegacyPasscodeHash(settings.passcodeHash)) {
      await updateWorkspaceSettings({ passcodeHash: hashPasscode(passcode) })
    }
    await setOperatorSession()
    return { success: true }
  }

  recordLoginFailure(client)
  return { success: false, error: 'Incorrect operator passcode.' }
}

export async function logoutOperator(): Promise<{ success: boolean }> {
  await clearOperatorSession()
  return { success: true }
}
