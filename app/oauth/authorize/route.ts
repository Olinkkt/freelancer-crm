import crypto from 'crypto'
import { checkIsAuthenticated, isAuthRequired, readRequestCookie } from '@/lib/auth/session'
import { getWorkspaceSettings } from '@/lib/db/repository'
import { CHALLENGE_RE, createAuthCode, getOAuthClient, normalizeScope, OAuthError, type OAuthClient } from '@/lib/db/oauth'
import { isAllowedRedirectUri, mcpResource, redirectUriMatches } from '@/lib/oauth/config'
import { publicOrigin } from '@/lib/public-origin'
import { consentPage, errorPage } from '@/lib/oauth/consent-page'

export const dynamic = 'force-dynamic'

const CSRF_COOKIE = 'crm_oauth_csrf'
const PARAMS = ['response_type', 'client_id', 'redirect_uri', 'code_challenge', 'code_challenge_method', 'state', 'scope', 'resource'] as const
type AuthorizeParams = Partial<Record<(typeof PARAMS)[number], string>>

type Validated =
  | { kind: 'ok'; client: OAuthClient; redirectUri: string; scope: string; resource: string | null; params: AuthorizeParams }
  /** Shown to the user: the client or redirect URI cannot be trusted, so never redirect */
  | { kind: 'page'; message: string; status: number }
  /** Reported back to the client through its redirect URI */
  | { kind: 'redirect'; redirectUri: string; error: string; description: string; state?: string }

function html(body: string, status = 200, extra: Record<string, string> = {}, formTarget?: string): Response {
  // Chrome applies form-action to the redirect after the form posts, so the client's origin must be listed
  const formAction = ["'self'", formTarget].filter(Boolean).join(' ')
  return new Response(body, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Security-Policy': `default-src 'none'; style-src 'unsafe-inline'; form-action ${formAction}; frame-ancestors 'none'; base-uri 'none'`,
      ...extra,
    },
  })
}

function redirectTo(redirectUri: string, values: Record<string, string | undefined>, req: Request): Response {
  const url = new URL(redirectUri)
  for (const [k, v] of Object.entries(values)) if (v !== undefined) url.searchParams.set(k, v)
  // RFC 9207: lets the client check the response came from the issuer it started with
  url.searchParams.set('iss', publicOrigin(req))
  return new Response(null, { status: 303, headers: { Location: url.toString(), 'Cache-Control': 'no-store' } })
}

function readParams(source: URLSearchParams): AuthorizeParams | 'duplicate' {
  const out: AuthorizeParams = {}
  for (const key of PARAMS) {
    const all = source.getAll(key)
    if (all.length > 1) return 'duplicate'
    if (all[0]) out[key] = all[0]
  }
  return out
}

async function validate(req: Request, source: URLSearchParams): Promise<Validated> {
  const params = readParams(source)
  if (params === 'duplicate') return { kind: 'page', message: 'The request repeats a parameter.', status: 400 }

  const client = params.client_id ? await getOAuthClient(params.client_id) : null
  if (!client) return { kind: 'page', message: 'Unknown client. Remove the connector and add it again.', status: 400 }

  // Always required, so /token can compare the exact same string
  const redirectUri = params.redirect_uri
  if (!redirectUri || !redirectUriMatches(client.redirectUris, redirectUri) || !isAllowedRedirectUri(redirectUri)) {
    return { kind: 'page', message: 'The redirect URI does not match the one this client registered.', status: 400 }
  }

  const fail = (error: string, description: string): Validated => ({ kind: 'redirect', redirectUri, error, description, state: params.state })
  if (params.response_type !== 'code') return fail('unsupported_response_type', 'response_type must be "code"')
  if (params.code_challenge_method !== 'S256' || !params.code_challenge || !CHALLENGE_RE.test(params.code_challenge)) {
    return fail('invalid_request', 'PKCE with code_challenge_method=S256 is required')
  }
  if (params.resource && params.resource.replace(/\/+$/, '') !== mcpResource(req)) {
    return fail('invalid_target', `resource must be ${mcpResource(req)}`)
  }
  let scope: string
  try {
    scope = normalizeScope(params.scope)
  } catch (err) {
    return fail('invalid_scope', err instanceof OAuthError ? err.description : 'Invalid scope')
  }
  return { kind: 'ok', client, redirectUri, scope, resource: params.resource ? mcpResource(req) : null, params }
}

/** OAuth only makes sense when the workspace is locked; otherwise anyone could mint long-lived tokens */
async function workspaceGate(): Promise<{ ok: true; operatorName: string } | { ok: false; message: string }> {
  const settings = await getWorkspaceSettings()
  if (!settings?.isClaimed) return { ok: false, message: 'Finish setting up the CRM before connecting apps.' }
  if (!isAuthRequired() && !settings.passcodeHash) {
    return { ok: false, message: 'Set an operator passcode (Settings) or AUTH_SECRET before connecting apps with OAuth.' }
  }
  return { ok: true, operatorName: settings.operatorName }
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && crypto.timingSafeEqual(x, y)
}

export async function GET(req: Request) {
  const url = new URL(req.url)
  const v = await validate(req, url.searchParams)
  if (v.kind === 'page') return html(errorPage(v.message), v.status)
  if (v.kind === 'redirect') return redirectTo(v.redirectUri, { error: v.error, error_description: v.description, state: v.state }, req)

  const gate = await workspaceGate()
  if (!gate.ok) return html(errorPage(gate.message), 403)

  if (!(await checkIsAuthenticated(req))) {
    // Reuse the normal passcode screen, then come straight back here
    const next = `/oauth/authorize${url.search}`
    return new Response(null, {
      status: 303,
      headers: { Location: `${publicOrigin(req)}/?next=${encodeURIComponent(next)}`, 'Cache-Control': 'no-store' },
    })
  }

  const csrf = crypto.randomBytes(32).toString('base64url')
  const secure = publicOrigin(req).startsWith('https://') ? '; Secure' : ''
  const hidden: Record<string, string> = {}
  for (const [k, val] of Object.entries(v.params)) if (val) hidden[k] = val
  hidden.redirect_uri = v.redirectUri

  return html(
    consentPage({
      clientName: v.client.clientName,
      redirectHost: new URL(v.redirectUri).host,
      operatorName: gate.operatorName,
      requestedWrite: v.scope.includes('write'),
      hidden,
      csrf,
    }),
    200,
    { 'Set-Cookie': `${CSRF_COOKIE}=${csrf}; Path=/oauth/authorize; HttpOnly; SameSite=Strict; Max-Age=600${secure}` },
    new URL(v.redirectUri).origin
  )
}

export async function POST(req: Request) {
  const type = req.headers.get('content-type') ?? ''
  if (!type.includes('application/x-www-form-urlencoded')) return html(errorPage('Unsupported request.'), 415)
  const form = new URLSearchParams(await req.text())

  // Double-submit CSRF check: the cookie is SameSite=Strict, so another site cannot post a matching pair
  const cookie = readRequestCookie(req, CSRF_COOKIE)
  const presented = form.get('csrf')
  if (!cookie || !presented || !safeEqual(cookie, presented)) {
    return html(errorPage('This approval form expired. Start connecting again.'), 403)
  }

  const v = await validate(req, form)
  if (v.kind === 'page') return html(errorPage(v.message), v.status)
  if (v.kind === 'redirect') return redirectTo(v.redirectUri, { error: v.error, error_description: v.description, state: v.state }, req)

  const gate = await workspaceGate()
  if (!gate.ok) return html(errorPage(gate.message), 403)
  if (!(await checkIsAuthenticated(req))) return html(errorPage('Your CRM session ended. Sign in and start again.'), 401)

  const clearCsrf = `${CSRF_COOKIE}=; Path=/oauth/authorize; HttpOnly; SameSite=Strict; Max-Age=0`
  const state = v.params.state

  if (form.get('decision') !== 'allow') {
    const res = redirectTo(v.redirectUri, { error: 'access_denied', error_description: 'The operator declined', state }, req)
    res.headers.append('Set-Cookie', clearCsrf)
    return res
  }

  // The operator may narrow write access to read-only, never widen it
  const scope = v.scope.includes('write') && form.get('allow_write') === '1' ? 'read write' : 'read'
  const code = await createAuthCode({
    clientId: v.client.clientId,
    redirectUri: v.redirectUri,
    codeChallenge: v.params.code_challenge as string,
    scope,
    resource: v.resource,
  })
  const res = redirectTo(v.redirectUri, { code, state }, req)
  res.headers.append('Set-Cookie', clearCsrf)
  return res
}
