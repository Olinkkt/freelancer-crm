import { z } from 'zod'
import { isAllowedRedirectUri } from '@/lib/oauth/config'
import { OAuthError, registerOAuthClient } from '@/lib/db/oauth'
import { oauthErrorResponse, oauthJson, oauthRateLimit, preflight } from '@/lib/oauth/http'

export const dynamic = 'force-dynamic'

const RegistrationRequest = z.object({
  redirect_uris: z.array(z.string()).min(1).max(10),
  client_name: z.string().optional(),
  grant_types: z.array(z.string()).optional(),
  response_types: z.array(z.string()).optional(),
  token_endpoint_auth_method: z.string().optional(),
  scope: z.string().optional(),
})

const GRANT_TYPES = ['authorization_code', 'refresh_token']

/**
 * Dynamic client registration (RFC 7591). Open, as MCP clients expect, but
 * only for allowed redirect URIs; a registration alone grants nothing until
 * the operator approves it on the consent page.
 */
export async function POST(req: Request) {
  const limited = oauthRateLimit(req, 'register', 10, 30)
  if (limited) return limited

  try {
    let body: unknown
    try {
      body = await req.json()
    } catch {
      throw new OAuthError('invalid_client_metadata', 'Body must be a JSON object')
    }
    const parsed = RegistrationRequest.safeParse(body)
    if (!parsed.success) {
      throw new OAuthError('invalid_client_metadata', 'redirect_uris (1–10 URLs) is required')
    }
    const meta = parsed.data

    const rejected = meta.redirect_uris.filter((uri) => !isAllowedRedirectUri(uri))
    if (rejected.length) {
      throw new OAuthError(
        'invalid_redirect_uri',
        'This server only accepts the redirect URIs of the Claude apps. Self-hosters can allow more with OAUTH_REDIRECT_URIS.'
      )
    }
    if (meta.grant_types && meta.grant_types.some((g) => !GRANT_TYPES.includes(g))) {
      throw new OAuthError('invalid_client_metadata', 'Only authorization_code and refresh_token grants are supported')
    }
    if (meta.response_types && meta.response_types.some((t) => t !== 'code')) {
      throw new OAuthError('invalid_client_metadata', 'Only the "code" response type is supported')
    }

    // Shown on the consent page; strip control characters and cap the length
    const clientName = (meta.client_name ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 80) || 'MCP client'
    const client = await registerOAuthClient({ clientName, redirectUris: [...new Set(meta.redirect_uris)] })

    return oauthJson(
      {
        client_id: client.clientId,
        client_id_issued_at: Math.floor(new Date(client.createdAt).getTime() / 1000),
        client_name: client.clientName,
        redirect_uris: client.redirectUris,
        grant_types: GRANT_TYPES,
        response_types: ['code'],
        // Public client: PKCE instead of a secret, whatever was asked for (RFC 7591 section 3.2.1 allows replacing it)
        token_endpoint_auth_method: 'none',
      },
      201
    )
  } catch (err) {
    return oauthErrorResponse(err)
  }
}

export const OPTIONS = preflight
