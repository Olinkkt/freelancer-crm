import { Kysely, PostgresDialect } from 'kysely'
import { LibsqlDialect } from '@libsql/kysely-libsql'
import { Pool } from 'pg'
import path from 'path'
import fs from 'fs'
import { Database } from './schema'
import { createSqliteClient } from './sqlite-client'

// Global cache for Next.js hot module reloading
const globalForDb = globalThis as unknown as {
  kyselyDb?: Kysely<Database>
}

const dbUrl = process.env.DATABASE_URL || 'file:./data/crm.db'

export const isPostgres = /^postgres(ql)?:\/\//.test(dbUrl)

function createDb(): Kysely<Database> {
  if (isPostgres) {
    // Coolify Option A: Managed PostgreSQL
    const pool = new Pool({
      connectionString: dbUrl,
      ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
    })

    return new Kysely<Database>({
      dialect: new PostgresDialect({ pool }),
    })
  }

  // Coolify Option B or Local Dev: Embedded SQLite / LibSQL
  let fileUrl = dbUrl
  if (!fileUrl.startsWith('file:') && !fileUrl.startsWith('sqlite:')) {
    fileUrl = `file:${fileUrl}`
  }

  // Extract raw path to ensure parent directory exists
  // file:./rel, file:rel, file:/abs and file:///abs are all valid; only the
  // empty-authority "//" is dropped, so an absolute path keeps its leading slash
  const rawPath = fileUrl.replace(/^(file:|sqlite:)/, '').replace(/^\/\/(?=\/)/, '')
  if (rawPath && !rawPath.startsWith(':memory:')) {
    try {
      const resolvedPath = path.isAbsolute(rawPath)
        ? rawPath
        : path.resolve(/*turbopackIgnore: true*/ process.cwd(), rawPath)
      const dir = path.dirname(resolvedPath)
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true })
      }
    } catch {
      // Ignore directory creation errors if read-only or in edge-like contexts
    }
  }

  return new Kysely<Database>({
    // The dialect is typed against the older client it bundles
    dialect: new LibsqlDialect({ client: createSqliteClient(fileUrl) as never }),
  })
}

export const db: Kysely<Database> = globalForDb.kyselyDb ?? createDb()

if (process.env.NODE_ENV !== 'production') {
  globalForDb.kyselyDb = db
}
