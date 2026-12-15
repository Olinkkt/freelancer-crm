import { protectedResourceMetadata } from '@/lib/oauth/metadata'
import { CORS_HEADERS, preflight } from '@/lib/oauth/http'

// RFC 9728 path-suffixed form (/.well-known/oauth-protected-resource/api/mcp), probed by some clients
export const dynamic = 'force-dynamic'

export function GET(req: Request) {
  return Response.json(protectedResourceMetadata(req), {
    headers: { ...CORS_HEADERS, 'Cache-Control': 'public, max-age=300' },
  })
}

export const OPTIONS = preflight
