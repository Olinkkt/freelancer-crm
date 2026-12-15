/**
 * OAuth 2.1 settings for the MCP endpoint. Everything here can be set per
 * deployment through environment variables, so any self-hosted copy works
 * without code changes.
 */

export const MCP_PATH = '/api/mcp'

export const ACCESS_TOKEN_TTL_SECONDS = 60 * 60 // 1 hour
export const REFRESH_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60 // 30 days
export const AUTH_CODE_TTL_SECONDS = 5 * 60 // 5 minutes

/** Scopes map onto the API token scopes. offline_access is accepted so clients ask for refresh tokens. */
export const OAUTH_SCOPES = ['read', 'write'] as const
export const SUPPORTED_SCOPES = [...OAUTH_SCOPES, 'offline_access'] as const

/**
 * Redirect URIs of the hosted Claude apps (claude.ai web, Desktop, mobile).
 * Source: claude.com/docs/connectors/building/authentication. The claude.com
 * variant is listed so a future move of the callback does not break connectors.
 */
export const CLAUDE_REDIRECT_URIS = [
  'https://claude.ai/api/mcp/auth_callback',
  'https://claude.com/api/mcp/auth_callback',
]

function stripSlash(url: string) {
  return url.replace(/\/+$/, '')
}

/**
 * The public origin of this CRM, e.g. https://crm.example.com.
 * Set PUBLIC_URL in production: without it the origin is taken from the
 * request (Host / X-Forwarded-* headers), which only a trusted reverse proxy
 * should be allowed to set.
 */
export function publicOrigin(req?: Request): string {
  const configured = process.env.PUBLIC_URL?.trim()
  if (configured) {
    try {
      return new URL(stripSlash(configured)).origin
    } catch {
      // fall through to the request origin
    }
  }
  if (req) {
    const url = new URL(req.url)
    const host = req.headers.get('x-forwarded-host')?.split(',')[0]?.trim() || req.headers.get('host') || url.host
    const proto =
      req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() ||
      (host.startsWith('localhost') || host.startsWith('127.0.0.1') ? 'http' : url.protocol.replace(':', ''))
    return `${proto}://${host}`
  }
  return 'http://localhost:3000'
}

/** The resource identifier (RFC 8707 / RFC 9728): the MCP URL exactly as the user enters it */
export const mcpResource = (req?: Request) => `${publicOrigin(req)}${MCP_PATH}`

export const resourceMetadataUrl = (req?: Request) => `${publicOrigin(req)}/.well-known/oauth-protected-resource`

/**
 * Redirect URIs a client may register. Defaults to Claude's hosted callbacks.
 * OAUTH_REDIRECT_URIS (comma-separated, exact URLs) replaces the list, for
 * self-hosters who connect other MCP clients.
 */
export function allowedRedirectUris(): string[] {
  const raw = process.env.OAUTH_REDIRECT_URIS?.trim()
  if (!raw) return CLAUDE_REDIRECT_URIS
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
}

/** Loopback callbacks on any port (Claude Code, MCP Inspector). Off unless OAUTH_ALLOW_LOOPBACK=true. */
export const loopbackAllowed = () => process.env.OAUTH_ALLOW_LOOPBACK === 'true'

function isLoopbackRedirect(uri: string): boolean {
  try {
    const u = new URL(uri)
    return u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1' || u.hostname === '[::1]')
  } catch {
    return false
  }
}

/** Whether a client may register this redirect URI. Exact string match, no prefixes or wildcards. */
export function isAllowedRedirectUri(uri: string): boolean {
  if (typeof uri !== 'string' || uri.length > 2000) return false
  try {
    const u = new URL(uri)
    if (u.hash) return false
  } catch {
    return false
  }
  if (allowedRedirectUris().includes(uri)) return true
  return loopbackAllowed() && isLoopbackRedirect(uri)
}

/**
 * Whether a redirect URI presented at /authorize or /token matches a
 * registered one. Exact match; for loopback URIs the port may differ
 * (RFC 8252 section 7.3), when loopback is enabled.
 */
export function redirectUriMatches(registered: string[], presented: string): boolean {
  if (registered.includes(presented)) return true
  if (!loopbackAllowed() || !isLoopbackRedirect(presented)) return false
  const p = new URL(presented)
  return registered.some((r) => {
    if (!isLoopbackRedirect(r)) return false
    const u = new URL(r)
    return u.hostname === p.hostname && u.pathname === p.pathname && u.search === p.search
  })
}
