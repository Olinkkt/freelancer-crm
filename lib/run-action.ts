import type { ActionResult } from '@/lib/action-result'
import { assertAuthenticated } from '@/lib/auth/session'
import { sanitizeErrorMessage } from '@/lib/errors'

/** Every server action: signed-in check, then the work; any failure comes back as one plain message */
export async function runAction<T>(failure: string, work: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    await assertAuthenticated()
    return { ok: true, data: await work() }
  } catch (err) {
    return { ok: false, error: sanitizeErrorMessage(err, failure) }
  }
}
