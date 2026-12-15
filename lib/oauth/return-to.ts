/**
 * Where to go after the passcode screen, from the `?next=` parameter that
 * /oauth/authorize sets. Only the consent page on this same origin is
 * allowed, so the parameter cannot be used as an open redirect.
 */
export function safeReturnTo(next: string | null | undefined, origin: string): string | null {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.includes('\\')) return null
  try {
    const url = new URL(next, origin)
    if (url.origin !== origin || url.pathname !== '/oauth/authorize') return null
    return url.pathname + url.search
  } catch {
    return null
  }
}
