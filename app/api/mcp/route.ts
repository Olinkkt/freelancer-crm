import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import { authenticateApi, InvalidTokenError } from '@/lib/api/auth'
import { toApiError } from '@/lib/api/errors'
import { errorResponse } from '@/lib/api/rest'
import { createMcpServer } from '@/lib/mcp/server'
import { resourceMetadataUrl } from '@/lib/oauth/config'

export const dynamic = 'force-dynamic'

/**
 * A 401 that points the client at the OAuth discovery document (RFC 9728),
 * which is how claude.ai finds out it should start the OAuth flow.
 */
function unauthorized(req: Request, err: unknown): Response {
  const res = errorResponse(err)
  const params = [`realm="freelancer-crm"`, `resource_metadata="${resourceMetadataUrl(req)}"`]
  if (err instanceof InvalidTokenError) params.push('error="invalid_token"')
  res.headers.set('www-authenticate', `Bearer ${params.join(', ')}`)
  return res
}

/**
 * MCP over Streamable HTTP, stateless: every request gets a fresh server
 * bound to the caller's token, so it fits route handlers and serverless hosts.
 */
async function handle(req: Request): Promise<Response> {
  let principal
  try {
    principal = await authenticateApi(req, { surface: 'mcp' })
  } catch (err) {
    return toApiError(err).code === 'unauthorized' ? unauthorized(req, err) : errorResponse(err)
  }

  const server = createMcpServer(principal)
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  })
  await server.connect(transport)
  try {
    return await transport.handleRequest(req)
  } finally {
    // JSON responses are complete once handleRequest resolves
    void transport.close()
    void server.close()
  }
}

export const GET = handle
export const POST = handle
export const DELETE = handle
