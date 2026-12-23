import { headers } from 'next/headers'

/**
 * The public origin of this CRM, e.g. https://crm.example.com, for links we
 * hand out (calendar feed, API docs, OAuth issuer, MCP resource).
 *
 * PUBLIC_URL wins. Without it the origin comes from the request (Host and
 * X-Forwarded-* headers), which only a trusted reverse proxy should set.
 */
export function publicOrigin(source?: Request | Pick<Headers, 'get'>): string {
  const configured = process.env.PUBLIC_URL?.trim()
  if (configured) {
    try {
      return new URL(configured).origin
    } catch {
      // fall through to the request
    }
  }
  if (!source) return 'http://localhost:3000'

  const headers = source instanceof Request ? source.headers : source
  const url = source instanceof Request ? new URL(source.url) : null
  const first = (name: string) => headers.get(name)?.split(',')[0]?.trim()

  const host = first('x-forwarded-host') || headers.get('host') || url?.host || 'localhost:3000'
  const local = host.startsWith('localhost') || host.startsWith('127.0.0.1')
  const proto = first('x-forwarded-proto') || url?.protocol.replace(':', '') || (local ? 'http' : 'https')
  return `${proto}://${host}`
}

/** Whether an origin works only on the computer the CRM runs on */
export function isLoopbackOrigin(origin: string): boolean {
  const { hostname } = new URL(origin)
  return hostname === 'localhost' || hostname.endsWith('.localhost') || hostname === '[::1]' || /^127(\.\d+){3}$/.test(hostname)
}

/** publicOrigin() for server actions, which have no Request object */
export async function actionOrigin(): Promise<string> {
  try {
    return publicOrigin(await headers())
  } catch {
    // Outside a request (tests, scripts)
    return publicOrigin()
  }
}
