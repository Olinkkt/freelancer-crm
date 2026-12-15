import crypto from 'crypto'
import { db } from './client'
import { ensureDbInitialized } from './init'
import type { ApiScope } from './api-tokens'
import {
  ACCESS_TOKEN_TTL_SECONDS,
  AUTH_CODE_TTL_SECONDS,
  OAUTH_SCOPES,
  REFRESH_TOKEN_TTL_SECONDS,
} from '@/lib/oauth/config'

/** Prefixes make the credentials recognisable (and greppable by secret scanners) */
export const ACCESS_TOKEN_PREFIX = 'fcrmo_'
export const REFRESH_TOKEN_PREFIX = 'fcrmr_'
const CODE_PREFIX = 'fcrmc_'
const CLIENT_PREFIX = 'mcp-client-'

/** An error the token endpoint returns as { error, error_description } (RFC 6749 section 5.2) */
export class OAuthError extends Error {
  constructor(
    readonly error:
      | 'invalid_request'
      | 'invalid_client'
      | 'invalid_grant'
      | 'unauthorized_client'
      | 'unsupported_grant_type'
      | 'invalid_scope'
      | 'invalid_redirect_uri'
      | 'invalid_client_metadata'
      | 'access_denied',
    readonly description: string,
    readonly status = 400
  ) {
    super(description)
    this.name = 'OAuthError'
  }
}

export interface OAuthClient {
  clientId: string
  clientName: string
  redirectUris: string[]
  createdAt: string
}

export interface TokenPair {
  accessToken: string
  refreshToken: string
  expiresIn: number
  scope: string
}

export interface OAuthGrant {
  clientId: string
  clientName: string
  scopes: ApiScope[]
  connectedAt: string
  lastUsedAt?: string
}

const sha256 = (value: string) => crypto.createHash('sha256').update(value).digest('hex')
const secret = (prefix: string) => prefix + crypto.randomBytes(32).toString('base64url')
const isoIn = (seconds: number) => new Date(Date.now() + seconds * 1000).toISOString()
const isPast = (iso: string) => new Date(iso).getTime() <= Date.now()

/** Normalises a requested scope string to the ones we grant, e.g. "write offline_access" → "read write" */
export function normalizeScope(raw: string | null | undefined): string {
  const requested = (raw ?? '').split(/\s+/).filter(Boolean)
  // No scope asked for: the operator still decides on the consent page
  if (requested.length === 0) return 'read write'
  const unknown = requested.filter((s) => s !== 'offline_access' && !(OAUTH_SCOPES as readonly string[]).includes(s))
  if (unknown.length) throw new OAuthError('invalid_scope', `Unknown scope: ${unknown.join(' ')}`)
  return requested.includes('write') ? 'read write' : 'read'
}

export const scopesOf = (scope: string): ApiScope[] => (scope.split(' ').includes('write') ? ['read', 'write'] : ['read'])

/** RFC 7636: code_challenge = BASE64URL(SHA256(code_verifier)) */
export function pkceChallenge(verifier: string): string {
  return crypto.createHash('sha256').update(verifier).digest('base64url')
}

const VERIFIER_RE = /^[A-Za-z0-9\-._~]{43,128}$/
export const CHALLENGE_RE = /^[A-Za-z0-9\-_]{43}$/

function verifyPkce(verifier: string, challenge: string): boolean {
  if (!VERIFIER_RE.test(verifier)) return false
  const a = Buffer.from(pkceChallenge(verifier))
  const b = Buffer.from(challenge)
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}

function mapClient(r: { client_id: string; client_name: string; redirect_uris: string; created_at: string }): OAuthClient {
  let redirectUris: string[] = []
  try {
    const parsed = JSON.parse(r.redirect_uris)
    if (Array.isArray(parsed)) redirectUris = parsed.filter((u): u is string => typeof u === 'string')
  } catch {
    // stored by us, so this only happens if the row was edited by hand
  }
  return { clientId: r.client_id, clientName: r.client_name, redirectUris, createdAt: r.created_at }
}

// -------------------------------------------------------------
// CLIENTS
// -------------------------------------------------------------

export async function registerOAuthClient(params: { clientName: string; redirectUris: string[] }): Promise<OAuthClient> {
  await ensureDbInitialized()
  await pruneAbandonedClients()
  const row = {
    client_id: CLIENT_PREFIX + crypto.randomBytes(16).toString('hex'),
    client_name: params.clientName,
    redirect_uris: JSON.stringify(params.redirectUris),
    created_at: new Date().toISOString(),
  }
  await db.insertInto('oauth_clients').values(row).execute()
  return mapClient(row)
}

export async function getOAuthClient(clientId: string): Promise<OAuthClient | null> {
  if (typeof clientId !== 'string' || !clientId.startsWith(CLIENT_PREFIX) || clientId.length > 100) return null
  await ensureDbInitialized()
  const row = await db.selectFrom('oauth_clients').selectAll().where('client_id', '=', clientId).executeTakeFirst()
  return row ? mapClient(row) : null
}

/** Registrations older than a day that never got a token are dropped, so open registration cannot pile up rows */
async function pruneAbandonedClients(): Promise<void> {
  const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
  await db
    .deleteFrom('oauth_clients')
    .where('created_at', '<', cutoff)
    .where((eb) =>
      eb.not(eb.exists(eb.selectFrom('oauth_tokens').select('id').whereRef('oauth_tokens.client_id', '=', 'oauth_clients.client_id')))
    )
    .execute()
}

// -------------------------------------------------------------
// AUTHORIZATION CODES
// -------------------------------------------------------------

export async function createAuthCode(params: {
  clientId: string
  redirectUri: string
  codeChallenge: string
  scope: string
  resource: string | null
}): Promise<string> {
  await ensureDbInitialized()
  const now = new Date().toISOString()
  // Housekeeping: expired codes and token pairs whose refresh token has lapsed
  await db.deleteFrom('oauth_codes').where('expires_at', '<', now).execute()
  await db.deleteFrom('oauth_tokens').where('refresh_expires_at', '<', now).execute()

  const code = secret(CODE_PREFIX)
  await db
    .insertInto('oauth_codes')
    .values({
      code_hash: sha256(code),
      family_id: crypto.randomUUID(),
      client_id: params.clientId,
      redirect_uri: params.redirectUri,
      code_challenge: params.codeChallenge,
      scope: params.scope,
      resource: params.resource,
      expires_at: isoIn(AUTH_CODE_TTL_SECONDS),
      used: 0,
      created_at: now,
    })
    .execute()
  return code
}

async function issueTokens(params: { familyId: string; clientId: string; scope: string; resource: string | null }): Promise<TokenPair> {
  const accessToken = secret(ACCESS_TOKEN_PREFIX)
  const refreshToken = secret(REFRESH_TOKEN_PREFIX)
  await db
    .insertInto('oauth_tokens')
    .values({
      id: crypto.randomUUID(),
      family_id: params.familyId,
      access_token_hash: sha256(accessToken),
      refresh_token_hash: sha256(refreshToken),
      client_id: params.clientId,
      scope: params.scope,
      resource: params.resource,
      expires_at: isoIn(ACCESS_TOKEN_TTL_SECONDS),
      refresh_expires_at: isoIn(REFRESH_TOKEN_TTL_SECONDS),
      revoked: 0,
      created_at: new Date().toISOString(),
      last_used_at: null,
    })
    .execute()
  return { accessToken, refreshToken, expiresIn: ACCESS_TOKEN_TTL_SECONDS, scope: params.scope }
}

async function revokeFamily(familyId: string): Promise<void> {
  await db.updateTable('oauth_tokens').set({ revoked: 1 }).where('family_id', '=', familyId).execute()
}

/** grant_type=authorization_code. The code is burnt on first use, whether or not the rest checks out. */
export async function redeemAuthCode(params: {
  code: string
  clientId: string
  redirectUri: string
  codeVerifier: string
  resource?: string | null
}): Promise<TokenPair> {
  await ensureDbInitialized()
  const invalid = () => new OAuthError('invalid_grant', 'The authorization code is invalid, expired or already used')
  const codeHash = sha256(params.code)
  const row = await db.selectFrom('oauth_codes').selectAll().where('code_hash', '=', codeHash).executeTakeFirst()
  if (!row) throw invalid()

  // Atomic single use: of two concurrent redemptions only one flips the flag
  const claimed = await db
    .updateTable('oauth_codes')
    .set({ used: 1 })
    .where('code_hash', '=', codeHash)
    .where('used', '=', 0)
    .executeTakeFirst()
  if (Number(claimed.numUpdatedRows) === 0) {
    // A replayed code means it leaked: revoke whatever was issued from it (RFC 6749 section 4.1.2)
    await revokeFamily(row.family_id)
    throw invalid()
  }

  if (isPast(row.expires_at)) throw invalid()
  if (row.client_id !== params.clientId) throw invalid()
  if (row.redirect_uri !== params.redirectUri) throw invalid()
  if (!verifyPkce(params.codeVerifier, row.code_challenge)) {
    throw new OAuthError('invalid_grant', 'PKCE verification failed')
  }
  if (params.resource && row.resource && params.resource !== row.resource) {
    throw new OAuthError('invalid_grant', 'resource does not match the authorization request')
  }
  if (!(await getOAuthClient(row.client_id))) throw new OAuthError('invalid_client', 'Unknown client', 401)

  return issueTokens({ familyId: row.family_id, clientId: row.client_id, scope: row.scope, resource: row.resource })
}

/** grant_type=refresh_token, with rotation: the presented refresh token stops working */
export async function refreshTokenPair(params: { refreshToken: string; clientId: string; scope?: string | null }): Promise<TokenPair> {
  await ensureDbInitialized()
  const invalid = () => new OAuthError('invalid_grant', 'The refresh token is invalid, expired or revoked')
  if (!params.refreshToken.startsWith(REFRESH_TOKEN_PREFIX)) throw invalid()
  const row = await db
    .selectFrom('oauth_tokens')
    .selectAll()
    .where('refresh_token_hash', '=', sha256(params.refreshToken))
    .executeTakeFirst()
  if (!row || row.client_id !== params.clientId) throw invalid()

  if (Number(row.revoked) === 1) {
    // A rotated-out refresh token came back: someone has a copy. End the whole grant.
    await revokeFamily(row.family_id)
    throw invalid()
  }
  if (isPast(row.refresh_expires_at)) throw invalid()

  const rotated = await db
    .updateTable('oauth_tokens')
    .set({ revoked: 1 })
    .where('id', '=', row.id)
    .where('revoked', '=', 0)
    .executeTakeFirst()
  if (Number(rotated.numUpdatedRows) === 0) {
    await revokeFamily(row.family_id)
    throw invalid()
  }

  if (!(await getOAuthClient(row.client_id))) throw new OAuthError('invalid_client', 'Unknown client', 401)

  // A refresh may narrow the scope, never widen it
  let scope = row.scope
  if (params.scope) {
    const requested = normalizeScope(params.scope)
    if (requested === 'read write' && row.scope !== 'read write') {
      throw new OAuthError('invalid_scope', 'A refresh cannot widen the granted scope')
    }
    scope = requested
  }
  return issueTokens({ familyId: row.family_id, clientId: row.client_id, scope, resource: row.resource })
}

/** Looks an access token up by hash. Expired, revoked or unknown tokens return null. */
export async function verifyOAuthAccessToken(
  plaintext: string
): Promise<{ tokenId: string; clientId: string; clientName: string; scopes: ApiScope[]; resource: string | null } | null> {
  if (!plaintext.startsWith(ACCESS_TOKEN_PREFIX)) return null
  await ensureDbInitialized()
  const row = await db
    .selectFrom('oauth_tokens')
    .innerJoin('oauth_clients', 'oauth_clients.client_id', 'oauth_tokens.client_id')
    .select([
      'oauth_tokens.id',
      'oauth_tokens.client_id',
      'oauth_tokens.scope',
      'oauth_tokens.resource',
      'oauth_tokens.expires_at',
      'oauth_tokens.revoked',
      'oauth_tokens.last_used_at',
      'oauth_clients.client_name',
    ])
    .where('oauth_tokens.access_token_hash', '=', sha256(plaintext))
    .executeTakeFirst()
  if (!row || Number(row.revoked) === 1 || isPast(row.expires_at)) return null

  const now = new Date()
  if (!row.last_used_at || now.getTime() - new Date(row.last_used_at).getTime() > 60_000) {
    await db.updateTable('oauth_tokens').set({ last_used_at: now.toISOString() }).where('id', '=', row.id).execute()
  }
  return {
    tokenId: row.id,
    clientId: row.client_id,
    clientName: row.client_name,
    scopes: scopesOf(row.scope),
    resource: row.resource,
  }
}

// -------------------------------------------------------------
// SETTINGS: connected apps
// -------------------------------------------------------------

/** Clients that hold at least one live grant, newest first */
export async function listOAuthGrants(): Promise<OAuthGrant[]> {
  await ensureDbInitialized()
  const now = new Date().toISOString()
  const rows = await db
    .selectFrom('oauth_tokens')
    .innerJoin('oauth_clients', 'oauth_clients.client_id', 'oauth_tokens.client_id')
    .select([
      'oauth_clients.client_id',
      'oauth_clients.client_name',
      'oauth_clients.created_at',
      'oauth_tokens.scope',
      'oauth_tokens.last_used_at',
    ])
    .where('oauth_tokens.revoked', '=', 0)
    .where('oauth_tokens.refresh_expires_at', '>', now)
    .orderBy('oauth_tokens.created_at', 'desc')
    .execute()

  const byClient = new Map<string, OAuthGrant>()
  for (const r of rows) {
    const existing = byClient.get(r.client_id)
    if (existing) {
      if (r.scope.includes('write')) existing.scopes = ['read', 'write']
      if (r.last_used_at && (!existing.lastUsedAt || r.last_used_at > existing.lastUsedAt)) existing.lastUsedAt = r.last_used_at
      continue
    }
    byClient.set(r.client_id, {
      clientId: r.client_id,
      clientName: r.client_name,
      scopes: scopesOf(r.scope),
      connectedAt: r.created_at,
      lastUsedAt: r.last_used_at ?? undefined,
    })
  }
  return [...byClient.values()]
}

/** Disconnects a client: its tokens stop working at once and it has to register and ask again */
export async function revokeOAuthClient(clientId: string): Promise<boolean> {
  await ensureDbInitialized()
  await db.updateTable('oauth_tokens').set({ revoked: 1 }).where('client_id', '=', clientId).execute()
  await db.deleteFrom('oauth_codes').where('client_id', '=', clientId).execute()
  const result = await db.deleteFrom('oauth_clients').where('client_id', '=', clientId).executeTakeFirst()
  return Number(result.numDeletedRows) > 0
}
