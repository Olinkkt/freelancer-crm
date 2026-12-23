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

/** A SQLite URL always starts with file: or sqlite: */
const sqliteUrl = /^(file|sqlite):/.test(dbUrl) ? dbUrl : `file:${dbUrl}`

/** Absolute path of the SQLite file. Null on PostgreSQL and for an in-memory database. */
export const sqliteFile = isPostgres ? null : sqlitePath(sqliteUrl)

function sqlitePath(url: string): string | null {
  // file:./rel, file:rel, file:/abs and file:///abs are all valid; only the
  // empty-authority "//" is dropped, so an absolute path keeps its leading slash
  const raw = url
    .replace(/^(file:|sqlite:)/, '')
    .replace(/\?.*$/, '')
    .replace(/^\/\/(?=\/)/, '')
    .replace(/^\/(?=[a-z]:)/i, '') // file:///C:/data/crm.db
  if (!raw || raw.startsWith(':memory:')) return null
  return path.isAbsolute(raw) ? raw : path.resolve(/*turbopackIgnore: true*/ process.cwd(), raw)
}

/** `true` encrypts but accepts any certificate (self-signed is common on private networks); `verify` also checks it */
function postgresSsl() {
  const mode = process.env.DATABASE_SSL
  return mode === 'true' || mode === 'verify' ? { rejectUnauthorized: mode === 'verify' } : undefined
}

function createDb(): Kysely<Database> {
  if (isPostgres) {
    // Coolify Option A: Managed PostgreSQL
    const pool = new Pool({
      connectionString: dbUrl,
      ssl: postgresSsl(),
    })

    return new Kysely<Database>({
      dialect: new PostgresDialect({ pool }),
    })
  }

  // Coolify Option B or Local Dev: Embedded SQLite / LibSQL
  if (sqliteFile) {
    try {
      fs.mkdirSync(path.dirname(sqliteFile), { recursive: true })
    } catch {
      // Ignore directory creation errors if read-only or in edge-like contexts
    }
  }

  return new Kysely<Database>({
    // The dialect is typed against the older client it bundles
    dialect: new LibsqlDialect({ client: createSqliteClient(sqliteUrl) as never }),
  })
}

export const db: Kysely<Database> = globalForDb.kyselyDb ?? createDb()

if (process.env.NODE_ENV !== 'production') {
  globalForDb.kyselyDb = db
}
