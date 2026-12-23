import path from 'node:path'
import { NextResponse } from 'next/server'
import { authenticateApi, requireScope } from '@/lib/api/auth'
import { errorResponse } from '@/lib/api/rest'
import * as repo from '@/lib/db/repository'
import { BackupPayloadSchema } from '@/lib/validations'
import { sanitizeErrorMessage } from '@/lib/errors'

export const dynamic = 'force-dynamic'

/**
 * GET /api/backup: the whole workspace as one JSON file.
 * The browser session, or an API token with the read scope (for scripted backups).
 */
export async function GET(req: Request) {
  try {
    await authenticateApi(req)
  } catch (err) {
    return errorResponse(err)
  }

  const workspace = await repo.getWorkspaceData()
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
  const payload = { version: '1.0', exportedAt: new Date().toISOString(), ...workspace }

  return new NextResponse(JSON.stringify(payload, null, 2), {
    headers: {
      'Content-Type': 'application/json',
      'Content-Disposition': `attachment; filename="freelancer-crm-backup-${timestamp}.json"`,
      'Cache-Control': 'no-store',
    },
  })
}

/** "This backup is damaged at deals.3.deliverables.0 (…)": enough to find the spot in the file */
function describeProblem(issue: { path: PropertyKey[]; message: string }): string {
  const at = issue.path.join('.')
  return at ? `This backup is damaged at ${at} (${issue.message}).` : `This is not a CRM backup (${issue.message}).`
}

/** POST /api/backup: restores a snapshot. The browser session, or an API token with the write scope. */
export async function POST(req: Request) {
  try {
    requireScope(await authenticateApi(req), 'write')
  } catch (err) {
    return errorResponse(err)
  }

  try {
    const parsed = BackupPayloadSchema.safeParse(await req.json())
    if (!parsed.success) {
      return NextResponse.json(
        { error: `${describeProblem(parsed.error.issues[0])} Nothing was changed.`, details: parsed.error.format() },
        { status: 400 }
      )
    }
    const { previousCopy, ...restored } = await repo.restoreWorkspaceData(parsed.data as Parameters<typeof repo.restoreWorkspaceData>[0])
    return NextResponse.json({
      success: true,
      restored,
      // Only the name: where the server keeps its files is nobody's business
      previousCopy: previousCopy && path.basename(previousCopy),
      message: 'Workspace restored successfully',
    })
  } catch (err) {
    return NextResponse.json({ error: sanitizeErrorMessage(err, 'Failed to restore workspace backup') }, { status: 500 })
  }
}
