import { getOAuthClient, OAuthError, redeemAuthCode, refreshTokenPair } from '@/lib/db/oauth'
import { oauthErrorResponse, oauthJson, oauthRateLimit, preflight } from '@/lib/oauth/http'

export const dynamic = 'force-dynamic'

/** client_id from the form, or from HTTP Basic (some public clients send "client_id:" with an empty secret) */
function presentedClientId(req: Request, form: URLSearchParams): string | null {
  const header = req.headers.get('authorization')
  if (header?.toLowerCase().startsWith('basic ')) {
    try {
      const decoded = Buffer.from(header.slice(6).trim(), 'base64').toString('utf8')
      const id = decodeURIComponent(decoded.split(':')[0] ?? '')
      if (id) return id
    } catch {
      // fall through to the form field
    }
  }
  return form.get('client_id')
}

/** Token endpoint: authorization_code (with PKCE) and refresh_token (with rotation) */
export async function POST(req: Request) {
  const limited = oauthRateLimit(req, 'token', 30, 120)
  if (limited) return limited

  try {
    const type = req.headers.get('content-type') ?? ''
    if (!type.toLowerCase().includes('application/x-www-form-urlencoded')) {
      throw new OAuthError('invalid_request', 'Send the token request as application/x-www-form-urlencoded')
    }
    const form = new URLSearchParams(await req.text())
    const field = (name: string) => {
      const value = form.get(name)
      if (!value) throw new OAuthError('invalid_request', `${name} is required`)
      if (form.getAll(name).length > 1) throw new OAuthError('invalid_request', `${name} was sent more than once`)
      return value
    }

    const clientId = presentedClientId(req, form)
    if (!clientId) throw new OAuthError('invalid_client', 'client_id is required', 401)
    if (!(await getOAuthClient(clientId))) throw new OAuthError('invalid_client', 'Unknown client', 401)

    const grantType = field('grant_type')
    let pair
    if (grantType === 'authorization_code') {
      pair = await redeemAuthCode({
        code: field('code'),
        clientId,
        redirectUri: field('redirect_uri'),
        codeVerifier: field('code_verifier'),
        resource: form.get('resource'),
      })
    } else if (grantType === 'refresh_token') {
      pair = await refreshTokenPair({ refreshToken: field('refresh_token'), clientId, scope: form.get('scope') })
    } else {
      throw new OAuthError('unsupported_grant_type', 'Use authorization_code or refresh_token')
    }

    return oauthJson({
      access_token: pair.accessToken,
      token_type: 'Bearer',
      expires_in: pair.expiresIn,
      refresh_token: pair.refreshToken,
      scope: pair.scope,
    })
  } catch (err) {
    return oauthErrorResponse(err)
  }
}

export const OPTIONS = preflight
