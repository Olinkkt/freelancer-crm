import { createClient, type Client, type InStatement, type Transaction } from '@libsql/client'

/** How long a write waits for another process (a backup, the sqlite3 shell) to let go of the file */
const BUSY_TIMEOUT_MS = 5000

/** `PRAGMA name` reads, `PRAGMA name = value` writes */
const isRead = (sql: string) => /^\s*(select\b|pragma\b[^=]*$)/i.test(sql)

/**
 * The SQLite client the app uses. SQLite takes one writer at a time and waiting for
 * its lock blocks the whole process, including the transaction that holds it. So
 * writes queue up here instead: a transaction has the database to itself until it
 * commits. Reads don't wait (WAL).
 *
 * Inside a transaction use only `trx`: a write through `db` would wait for itself.
 */
export function createSqliteClient(url: string): Client {
  const client = createClient({ url, timeout: BUSY_TIMEOUT_MS })
  let lastInLine: Promise<void> = Promise.resolve()

  /** Resolves when it is this caller's turn, with the function that lets the next one go */
  const takeTurn = async (): Promise<() => void> => {
    const previous = lastInLine
    let done!: () => void
    lastInLine = new Promise((resolve) => (done = resolve))
    await previous
    return done
  }

  const execute = async (stmt: InStatement) => {
    if (isRead(typeof stmt === 'string' ? stmt : stmt.sql)) return client.execute(stmt)
    const done = await takeTurn()
    try {
      return await client.execute(stmt)
    } finally {
      done()
    }
  }

  const transaction = async (): Promise<Transaction> => {
    const done = await takeTurn()
    let trx: Transaction
    try {
      trx = await client.transaction('write')
    } catch (err) {
      done()
      throw err
    }
    return new Proxy(trx, {
      get(target, key) {
        const value = Reflect.get(target, key, target)
        if (typeof value !== 'function') return value
        if (key === 'commit') {
          // A failed commit is followed by a rollback, which ends the turn
          return async () => {
            await target.commit()
            done()
          }
        }
        if (key === 'rollback' || key === 'close') {
          return async () => {
            try {
              await target[key]()
            } finally {
              done()
            }
          }
        }
        return value.bind(target)
      },
    })
  }

  return new Proxy(client, {
    get(target, key) {
      if (key === 'execute') return execute
      if (key === 'transaction') return transaction
      const value = Reflect.get(target, key, target)
      return typeof value === 'function' ? value.bind(target) : value
    },
  })
}
