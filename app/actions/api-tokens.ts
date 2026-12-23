'use server'

import { actionOrigin } from '@/lib/public-origin'
import { runAction } from '@/lib/run-action'
import { createApiToken, listApiTokens, revokeApiToken, type ApiScope } from '@/lib/db/api-tokens'
import { listOAuthGrants, revokeOAuthClient } from '@/lib/db/oauth'

export async function listApiTokensAction() {
  return runAction('Failed to list API tokens', async () => ({
    tokens: await listApiTokens(),
    origin: await actionOrigin(),
  }))
}

/** Returns the plaintext once; it is never readable again */
export async function createApiTokenAction(name: string, scopes: ApiScope[]) {
  return runAction('Failed to create API token', () => createApiToken({ name, scopes }))
}

export async function revokeApiTokenAction(id: string) {
  return runAction('Failed to revoke API token', () => revokeApiToken(id))
}

/** Apps connected through OAuth (claude.ai custom connectors) */
export async function listOAuthGrantsAction() {
  return runAction('Failed to list connected apps', () => listOAuthGrants())
}

export async function revokeOAuthClientAction(clientId: string) {
  return runAction('Failed to disconnect app', async () => {
    if (typeof clientId !== 'string' || !clientId) throw new Error('Client id is required')
    return revokeOAuthClient(clientId)
  })
}
