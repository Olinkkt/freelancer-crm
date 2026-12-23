import fs from 'node:fs'
import path from 'node:path'
import { sql } from 'kysely'
import { db, sqliteFile } from './client'

export type SnapshotReason = 'before-update' | 'before-restore'

/** Older copies are deleted, counted separately for each reason */
const KEEP = 5

/**
 * Copies the whole SQLite database into `backups/` next to it and returns the path.
 * Null when there is no file to copy: PostgreSQL (its own backups cover it) or an
 * in-memory database. Throws when the copy fails, so nothing risky runs without one.
 */
export async function snapshotDatabase(reason: SnapshotReason): Promise<string | null> {
  if (!sqliteFile) return null

  const { dir, name } = path.parse(sqliteFile)
  const folder = path.join(dir, 'backups')
  fs.mkdirSync(folder, { recursive: true })

  const prefix = `${name}-${reason}-`
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const file = path.join(folder, `${prefix}${stamp}.db`)
  // Unlike copying the file, this includes what is still in the write-ahead log
  await sql`VACUUM INTO ${file}`.execute(db)

  // The names sort by time
  const copies = fs.readdirSync(folder).filter((f) => f.startsWith(prefix) && f.endsWith('.db')).sort()
  for (const old of copies.slice(0, -KEEP)) {
    try {
      fs.rmSync(path.join(folder, old), { force: true })
    } catch {
      // Open in another program (Windows): the next copy tries again
    }
  }
  return file
}
