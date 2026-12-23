/**
 * What a server action returns. Errors travel as data because Next.js strips
 * the message off anything a server action throws in production.
 */
export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: string }

/** The action's data, or an Error carrying the server's plain-words message */
export async function unwrap<T>(result: Promise<ActionResult<T>>): Promise<T> {
  const res = await result
  if (!res.ok) throw new Error(res.error)
  return res.data
}

export function errorMessage(err: unknown, fallback: string): string {
  // What browsers throw when fetch gets no answer: "Failed to fetch", "Load failed", "NetworkError when…"
  if (err instanceof TypeError && /fetch|load failed|network/i.test(err.message)) {
    return 'The server did not answer. Check that the CRM is running and try again.'
  }
  return err instanceof Error && err.message ? err.message : fallback
}
