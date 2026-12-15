import { publicOrigin } from '@/lib/public-origin'
import { OAUTH_SCOPES, SUPPORTED_SCOPES, mcpResource } from './config'

/** RFC 9728 protected resource metadata for /api/mcp */
export function protectedResourceMetadata(req: Request) {
  const origin = publicOrigin(req)
  return {
    resource: mcpResource(req),
    authorization_servers: [origin],
    scopes_supported: [...OAUTH_SCOPES],
    bearer_methods_supported: ['header'],
    resource_name: 'Freelancer CRM',
    resource_documentation: `${origin}/llms.txt`,
  }
}

/** RFC 8414 authorization server metadata. Public clients with PKCE only. */
export function authorizationServerMetadata(req: Request) {
  const origin = publicOrigin(req)
  return {
    issuer: origin,
    authorization_endpoint: `${origin}/oauth/authorize`,
    token_endpoint: `${origin}/oauth/token`,
    registration_endpoint: `${origin}/oauth/register`,
    response_types_supported: ['code'],
    response_modes_supported: ['query'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'],
    scopes_supported: [...SUPPORTED_SCOPES],
    authorization_response_iss_parameter_supported: true,
    service_documentation: `${origin}/llms.txt`,
  }
}
