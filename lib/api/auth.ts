import crypto from 'crypto'
import { checkIsAuthenticated } from '@/lib/auth/session'
import { TOKEN_PREFIX, verifyApiToken, type ApiScope } from '@/lib/db/api-tokens'
import { ACCESS_TOKEN_PREFIX, verifyOAuthAccessToken } from '@/lib/db/oauth'
import { mcpResource } from '@/lib/oauth/config'
import { publicOrigin } from '@/lib/public-origin'
import { ApiError } from './errors'

export type Principal =
  | { kind: 'token'; tokenId: string; tokenName: string; scopes: ApiScope[] }
  /** The operator in the browser (session cookie), or anyone when the workspace has no passcode */
  | { kind: 'operator'; scopes: ApiScope[] }

function bearer(req: Request): string | null {
  const header = req.headers.get('authorization')
  if (header) {
    const [scheme, value] = header.split(' ')
    if (scheme?.toLowerCase() === 'bearer' && value) return value.trim()
  }
  return req.headers.get('x-api-key')?.trim() || null
}

/** MCP_STATIC_TOKEN shorter than this is ignored: it would be guessable */
const MIN_STATIC_TOKEN_LENGTH = 32

let warnedShortStaticToken = false

/** The static MCP token from the environment, if one is set and long enough. Never stored or logged. */
function staticMcpToken(): string | null {
  const value = process.env.MCP_STATIC_TOKEN?.trim()
  if (!value) return null
  if (value.length < MIN_STATIC_TOKEN_LENGTH) {
    if (!warnedShortStaticToken) {
      console.warn(`[mcp] MCP_STATIC_TOKEN is ignored: use at least ${MIN_STATIC_TOKEN_LENGTH} characters (openssl rand -hex 32)`)
      warnedShortStaticToken = true
    }
    return null
  }
  return value
}

/** Compares hashes so neither the length nor the content leaks through timing */
function matchesSecret(presented: string, expected: string): boolean {
  const a = crypto.createHash('sha256').update(presented).digest()
  const b = crypto.createHash('sha256').update(expected).digest()
  return crypto.timingSafeEqual(a, b)
}

/** Set on 401s from /api/mcp so the client can tell an expired token (refresh it) from a missing one */
export class InvalidTokenError extends ApiError {
  constructor(message: string, hint?: string) {
    super('unauthorized', message, { hint })
    this.name = 'InvalidTokenError'
  }
}

/**
 * Without a token, a request counts as the operator because of a cookie, or because there
 * is no passcode at all. Any website open in the same browser can send such requests, so
 * only the app's own pages (and tools that are not browsers) may.
 */
function assertFromThisApp(req: Request): void {
  const site = req.headers.get('sec-fetch-site')
  const origin = req.headers.get('origin')
  const hosts = [req.headers.get('host'), req.headers.get('x-forwarded-host')?.split(',')[0].trim(), new URL(publicOrigin(req)).host]
  const foreignOrigin = origin !== null && !(URL.canParse(origin) && hosts.includes(new URL(origin).host))
  if (foreignOrigin || (site !== null && site !== 'same-origin' && site !== 'none')) {
    throw new ApiError('unauthorized', 'Requests from other websites need an API token', {
      hint: 'Send "Authorization: Bearer fcrm_…". Create a token in Settings → API.',
    })
  }

  // Forms and "simple" requests can cross sites; JSON can't without asking first
  const type = req.headers.get('content-type')
  if (req.method !== 'GET' && type && !/^application\/([\w.-]+\+)?json\b/i.test(type)) {
    throw new ApiError('validation_failed', 'Send the body as JSON', { hint: 'Set "Content-Type: application/json".' })
  }
}

/**
 * Authenticates a /api/v1 or /api/mcp request.
 * A scoped token (fcrm_…) wins. Without one, the browser session cookie counts.
 * On /api/mcp, an OAuth access token (fcrmo_…) or MCP_STATIC_TOKEN also works.
 * The raw passcode / AUTH_SECRET is never accepted here.
 */
export async function authenticateApi(req: Request, opts: { surface?: 'rest' | 'mcp' } = {}): Promise<Principal> {
  const presented = bearer(req)
  if (presented) {
    if (opts.surface === 'mcp') {
      const staticToken = staticMcpToken()
      if (staticToken && matchesSecret(presented, staticToken)) {
        return { kind: 'token', tokenId: 'env:mcp-static', tokenName: 'MCP_STATIC_TOKEN', scopes: ['read', 'write'] }
      }
    }
    if (presented.startsWith(ACCESS_TOKEN_PREFIX)) {
      if (opts.surface !== 'mcp') {
        throw new ApiError('unauthorized', 'OAuth access tokens only work on /api/mcp', {
          hint: 'Create an API token in Settings → API for the REST API.',
        })
      }
      const grant = await verifyOAuthAccessToken(presented)
      // A token is bound to the MCP URL it was issued for (RFC 8707)
      if (!grant || (grant.resource && grant.resource !== mcpResource(req))) {
        throw new InvalidTokenError('Invalid, expired or revoked access token', 'Refresh the token or connect again.')
      }
      return { kind: 'token', tokenId: `oauth:${grant.clientId}`, tokenName: grant.clientName, scopes: grant.scopes }
    }
    if (!presented.startsWith(TOKEN_PREFIX)) {
      throw new ApiError('unauthorized', 'Unknown credential', {
        hint: `Use an API token (starts with "${TOKEN_PREFIX}"). Create one in Settings → API.`,
      })
    }
    const token = await verifyApiToken(presented)
    if (!token) {
      throw new ApiError('unauthorized', 'Invalid or revoked API token', {
        hint: 'Create a new token in Settings → API.',
      })
    }
    return { kind: 'token', tokenId: token.id, tokenName: token.name, scopes: token.scopes }
  }

  if (await checkIsAuthenticated(req)) {
    assertFromThisApp(req)
    return { kind: 'operator', scopes: ['read', 'write'] }
  }

  throw new ApiError('unauthorized', 'Authentication required', {
    hint: 'Send "Authorization: Bearer fcrm_…". Create a token in Settings → API.',
  })
}

export function requireScope(principal: Principal, scope: ApiScope): void {
  if (!principal.scopes.includes(scope)) {
    throw new ApiError('insufficient_scope', `This token lacks the "${scope}" scope`, {
      hint: 'Ask the operator for a token with write access, or use a read-only operation.',
    })
  }
}

export const principalTokenId = (p: Principal) => (p.kind === 'token' ? p.tokenId : null)
