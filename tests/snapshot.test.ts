import { after, before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createClient } from '@libsql/client'
import { sql } from 'kysely'
import { db, sqliteFile } from '@/lib/db/client'
import { ensureDbInitialized } from '@/lib/db/init'
import * as repo from '@/lib/db/repository'
import { snapshotDatabase } from '@/lib/db/sqlite-snapshot'

const folder = path.join(path.dirname(sqliteFile!), 'backups')
const copies = (reason: string) =>
  fs.existsSync(folder) ? fs.readdirSync(folder).filter((f) => f.startsWith(`test-${reason}-`)).sort() : []
const removeCopies = () => {
  for (const f of [...copies('before-update'), ...copies('before-restore')]) fs.rmSync(path.join(folder, f), { force: true })
}
const version = async () => (await sql<{ user_version: number }>`PRAGMA user_version`.execute(db)).rows[0].user_version

/** What a copy holds, read with a client of its own */
async function dealsIn(file: string) {
  // Windows keeps an opened database locked for a while, so open a duplicate
  const duplicate = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'crm-copy-')), 'copy.db')
  fs.copyFileSync(file, duplicate)
  const copy = createClient({ url: `file:${duplicate.replaceAll('\\', '/')}` })
  try {
    return (await copy.execute('SELECT title, stage FROM deals')).rows.map((r) => `${r.title}: ${r.stage}`)
  } finally {
    copy.close()
  }
}

const deal = (title: string) =>
  repo.createDeal({ title, contactName: 'Jana', value: '', rawAmount: 1, stage: 'Lead', next: 'Call', color: 'blue' })
const wipe = async () => {
  for (const table of ['deals', 'contacts'] as const) await db.deleteFrom(table).execute()
}

describe('copies of the database', () => {
  before(async () => {
    await ensureDbInitialized()
    await wipe()
    removeCopies()
  })
  after(async () => {
    await wipe()
    removeCopies()
  })

  it('an older database is copied before it is updated, once', async () => {
    const { id } = await deal('Old deal')
    await db.updateTable('deals').set({ stage: 'Paid' }).where('id', '=', id).execute()
    await sql`PRAGMA user_version = 0`.execute(db)

    await ensureDbInitialized(true)
    assert.equal((await repo.getDealById(id))?.stage, 'Closed')
    assert.equal(copies('before-update').length, 1)
    // The copy still has the stage the update rewrote
    assert.deepEqual(await dealsIn(path.join(folder, copies('before-update')[0])), ['Old deal: Paid'])

    assert.ok((await version()) > 0)
    await ensureDbInitialized(true)
    assert.equal(copies('before-update').length, 1)
  })

  it('stops the update when the copy fails, and tries again next time', async () => {
    await sql`PRAGMA user_version = 0`.execute(db)
    const aside = `${folder}-aside`
    fs.renameSync(folder, aside)
    fs.writeFileSync(folder, 'a file where the folder should be')
    try {
      await assert.rejects(ensureDbInitialized(true))
      assert.equal(await version(), 0)
    } finally {
      fs.rmSync(folder)
      fs.renameSync(aside, folder)
    }
    await ensureDbInitialized()
    assert.ok((await version()) > 0)
  })

  it('a restore keeps a copy of what it replaces', async () => {
    await wipe()
    await deal('Mine')
    const { previousCopy } = await repo.restoreWorkspaceData({ contacts: [{ id: 'c', name: 'Petr', email: '', color: 'blue' } as never] })
    assert.equal((await repo.getWorkspaceData()).deals.length, 0)
    assert.deepEqual(await dealsIn(previousCopy!), ['Mine: Lead'])
  })

  it('keeps the newest five for each reason', async () => {
    const updates = copies('before-update')
    let newest: string | null = null
    for (let i = 0; i < 7; i++) {
      newest = await snapshotDatabase('before-restore')
      await new Promise((r) => setTimeout(r, 5))
    }
    assert.equal(copies('before-restore').length, 5)
    assert.equal(copies('before-restore').at(-1), path.basename(newest!))
    assert.deepEqual(copies('before-update'), updates)
  })
})
