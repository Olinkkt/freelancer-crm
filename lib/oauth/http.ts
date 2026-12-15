import { consumeRateLimit } from '@/lib/api/rate-limit'
import { clientAddress } from '@/lib/auth/login-throttle'
import { OAuthError } from '@/lib/db/oauth'

/**
 * Discovery, registration and token endpoints carry no cookies, so any origin
 * may call them (browser-based MCP clients need this). /oauth/authorize does not get CORS.
 */
export const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, MCP-Protocol-Version',
  'Access-Control-Max-Age': '86400',
}

export const preflight = () => new Response(null, { status: 204, headers: CORS_HEADERS })

export function oauthJson(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      Pragma: 'no-cache',
      ...CORS_HEADERS,
      ...extra,
    },
  })
}

/** RFC 6749 section 5.2 error body. Never includes the presented credential. */
export function oauthErrorResponse(err: unknown): Response {
  if (err instanceof OAuthError) {
    const extra: Record<string, string> = err.status === 401 ? { 'WWW-Authenticate': 'Basic realm="oauth"' } : {}
    return oauthJson({ error: err.error, error_description: err.description }, err.status, extra)
  }
  // Log the failure kind only: request bodies here hold codes and tokens
  console.error('[oauth] unexpected error:', err instanceof Error ? err.name : typeof err)
  return oauthJson({ error: 'server_error', error_description: 'Internal error' }, 500)
}

/**
 * Applies a per-client and a global per-minute limit.
 * Returns a 429 response when either is spent, otherwise null.
 */
export function oauthRateLimit(req: Request, endpoint: string, perClient: number, global: number): Response | null {
  const retry =
    consumeRateLimit(`oauth:${endpoint}:ip:${clientAddress(req.headers)}`, perClient) ||
    consumeRateLimit(`oauth:${endpoint}:all`, global)
  if (retry === 0) return null
  return oauthJson(
    { error: 'slow_down', error_description: `Too many requests. Retry in ${retry} seconds.` },
    429,
    { 'Retry-After': String(retry) }
  )
}
