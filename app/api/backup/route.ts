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
        { error: 'Invalid backup payload structure', details: parsed.error.format() },
        { status: 400 }
      )
    }
    const restored = await repo.restoreWorkspaceData(parsed.data as Parameters<typeof repo.restoreWorkspaceData>[0])
    return NextResponse.json({ success: true, restored, message: 'Workspace restored successfully' })
  } catch (err) {
    return NextResponse.json({ error: sanitizeErrorMessage(err, 'Failed to restore workspace backup') }, { status: 500 })
  }
}
