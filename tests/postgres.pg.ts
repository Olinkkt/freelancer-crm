// Runs only against PostgreSQL: `pnpm test:postgres` with TEST_POSTGRES_URL set to a
// database that may be emptied. CI starts one.
import { after, before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { sql } from 'kysely'
import { handleRest } from '@/lib/api/rest'
import { createApiToken, verifyApiToken } from '@/lib/db/api-tokens'
import { db, isPostgres } from '@/lib/db/client'
import { ensureDbInitialized } from '@/lib/db/init'
import * as repo from '@/lib/db/repository'

const TABLES = [
  'follow_ups', 'deals', 'contacts', 'workspace_settings', 'api_tokens', 'api_audit_log',
  'invoicer_link', 'oauth_clients', 'oauth_codes', 'oauth_tokens',
]
const newDeal = (title: string) =>
  repo.createDeal({ title, contactName: 'Jana', value: '', rawAmount: 1500.5, stage: 'Lead', next: 'Call', color: 'blue' })

describe('PostgreSQL', () => {
  before(async () => {
    assert.ok(isPostgres)
    for (const table of TABLES) await sql`DROP TABLE IF EXISTS ${sql.table(table)}`.execute(db)
    await ensureDbInitialized()
  })
  after(() => db.destroy())

  it('sets up an empty database, and again without harm', async () => {
    await ensureDbInitialized(true)
    await repo.claimWorkspace({ operatorName: 'T', operatorEmail: 't@example.com', currency: 'USD', currencySymbol: '$', locale: 'en-US' })
    assert.equal((await repo.getWorkspaceSettings())?.isClaimed, true)
  })

  it('saves, changes and deletes a deal, cents included', async () => {
    const deal = await newDeal('Shop')
    assert.equal(deal.rawAmount, 1500.5)
    assert.equal((await repo.moveDealStage(deal.id, 'Qualified'))?.stage, 'Qualified')
    assert.equal((await repo.updateDeal({ id: deal.id, waiting: true }))?.waiting, true)
    assert.equal(await repo.deleteDeal(deal.id), true)
    assert.equal(await repo.getDealById(deal.id), null)
  })

  it('parallel changes to one deal all land', async () => {
    const deal = await newDeal('Busy')
    await Promise.all(
      Array.from({ length: 8 }, (_, i) => repo.changeDeal(deal.id, (d) => ({ ...d, notes: `${d.notes ?? ''}[${i}]` })))
    )
    const notes = (await repo.getDealById(deal.id))?.notes ?? ''
    for (let i = 0; i < 8; i++) assert.ok(notes.includes(`[${i}]`), notes)
  })

  it('restores a backup, without a file copy', async () => {
    const { deals, contacts, followUps } = await repo.getWorkspaceData()
    const restored = await repo.restoreWorkspaceData({ deals, contacts, followUps })
    assert.equal(restored.dealsCount, deals.length)
    assert.equal(restored.previousCopy, null)
  })

  it('serves the API with a token and replays a retry', async () => {
    const { plaintext } = await createApiToken({ name: 'pg', scopes: ['write'] })
    assert.ok(await verifyApiToken(plaintext))
    const post = () =>
      handleRest(
        new Request('http://localhost:3000/api/v1/deals', {
          method: 'POST',
          headers: { authorization: `Bearer ${plaintext}`, 'content-type': 'application/json', 'idempotency-key': 'pg-1' },
          body: JSON.stringify({ title: 'Once', contactName: 'Petr', waiting: true }),
        }),
        ['deals']
      )
    const [a, b] = await Promise.all([post(), post()])
    assert.equal((await a.json()).id, (await b.json()).id)
  })
})
