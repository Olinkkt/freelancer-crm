'use server'

import { actionOrigin } from '@/lib/public-origin'
import { assertAuthenticated } from '@/lib/auth/session'
import { createApiToken, listApiTokens, revokeApiToken, type ApiScope, type ApiToken } from '@/lib/db/api-tokens'
import { listOAuthGrants, revokeOAuthClient, type OAuthGrant } from '@/lib/db/oauth'
import { sanitizeErrorMessage } from '@/lib/errors'

export async function listApiTokensAction(): Promise<{ tokens: ApiToken[]; origin: string }> {
  await assertAuthenticated()
  try {
    return { tokens: await listApiTokens(), origin: await actionOrigin() }
  } catch (err) {
    throw new Error(sanitizeErrorMessage(err, 'Failed to list API tokens'))
  }
}

/** Returns the plaintext once; it is never readable again */
export async function createApiTokenAction(name: string, scopes: ApiScope[]): Promise<{ token: ApiToken; plaintext: string }> {
  await assertAuthenticated()
  try {
    return await createApiToken({ name, scopes })
  } catch (err) {
    throw new Error(sanitizeErrorMessage(err, 'Failed to create API token'))
  }
}

export async function revokeApiTokenAction(id: string): Promise<boolean> {
  await assertAuthenticated()
  try {
    return await revokeApiToken(id)
  } catch (err) {
    throw new Error(sanitizeErrorMessage(err, 'Failed to revoke API token'))
  }
}

/** Apps connected through OAuth (claude.ai custom connectors) */
export async function listOAuthGrantsAction(): Promise<OAuthGrant[]> {
  await assertAuthenticated()
  try {
    return await listOAuthGrants()
  } catch (err) {
    throw new Error(sanitizeErrorMessage(err, 'Failed to list connected apps'))
  }
}

export async function revokeOAuthClientAction(clientId: string): Promise<boolean> {
  await assertAuthenticated()
  if (typeof clientId !== 'string' || !clientId) throw new Error('Client id is required')
  try {
    return await revokeOAuthClient(clientId)
  } catch (err) {
    throw new Error(sanitizeErrorMessage(err, 'Failed to disconnect app'))
  }
}
