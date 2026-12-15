import { buildOpenApiSpec } from '@/lib/api/openapi'
import { publicOrigin } from '@/lib/public-origin'

export const dynamic = 'force-dynamic'

/** Public: the spec describes the API, it holds no workspace data */
export async function GET(req: Request) {
  return new Response(JSON.stringify(buildOpenApiSpec(publicOrigin(req)), null, 2), {
    headers: { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*' },
  })
}
