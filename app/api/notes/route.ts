import { z } from 'zod'
import { authenticateApi, requireScope } from '@/lib/api/auth'
import { ApiError } from '@/lib/api/errors'
import { errorResponse } from '@/lib/api/rest'
import * as repo from '@/lib/db/repository'
import { IdInput, NotesInput } from '@/lib/validations'

const LeavingNotes = z.object({ dealId: IdInput, notes: NotesInput, base: NotesInput })

/**
 * POST /api/notes: the last typed notes, sent by the notes editor while its page closes.
 * A server action would be cut off then. Same merge as the autosave, so arriving twice is harmless.
 */
export async function POST(req: Request) {
  try {
    requireScope(await authenticateApi(req), 'write')
    const parsed = LeavingNotes.safeParse(await req.json().catch(() => null))
    if (!parsed.success) throw new ApiError('validation_failed', 'Expected dealId, notes and base')
    const { dealId, notes, base } = parsed.data
    if (!(await repo.saveDealNotes(dealId, notes, base))) throw new ApiError('not_found', 'Deal not found')
    return new Response(null, { status: 204 })
  } catch (err) {
    return errorResponse(err)
  }
}
