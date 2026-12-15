import { llmsTxt } from '@/lib/api/llms'
import { publicOrigin } from '@/lib/public-origin'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  return new Response(llmsTxt(publicOrigin(req)), { headers: { 'content-type': 'text/plain; charset=utf-8' } })
}
