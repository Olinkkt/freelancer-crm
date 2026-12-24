import { after, before, beforeEach, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { POST } from '@/app/api/backup/route'
import { updateWorkspaceSettingsAction } from '@/app/actions/auth'
import { OPERATIONS_BY_NAME } from '@/lib/api/operations'
import { runOperation } from '@/lib/api/run'
import { formatMoney } from '@/lib/config'
import { getDateString, todayIn } from '@/lib/date-utils'
import { db } from '@/lib/db/client'
import * as repo from '@/lib/db/repository'

const clear = async () => {
  for (const table of ['deals', 'contacts', 'follow_ups', 'workspace_settings', 'api_audit_log'] as const) await db.deleteFrom(table).execute()
}
const claim = () =>
  repo.claimWorkspace({ operatorName: 'T', operatorEmail: 't@example.com', currency: 'CZK', currencySymbol: 'Kč', locale: 'cs-CZ' })
const addDeal = () =>
  repo.createDeal({ title: 'Site', contactName: 'Jana', value: '1', rawAmount: 1000, stage: 'Lead', next: 'Call', color: 'blue' })

const run = async (name: string, input: unknown = {}) => {
  const op = OPERATIONS_BY_NAME.get(name)!
  return (await runOperation(op, input, { principal: { kind: 'operator', scopes: ['read', 'write'] }, via: 'rest' })).result as any
}

before(() => repo.getWorkspaceSettings())
beforeEach(async () => {
  delete process.env.AUTH_SECRET
  await clear()
  await claim()
})
after(clear)

describe('a backup with an unknown locale', () => {
  const restore = (settings: unknown) =>
    POST(
      new Request('http://localhost:3000/api/backup', {
        method: 'POST',
        headers: { host: 'localhost:3000', 'Content-Type': 'application/json' },
        body: JSON.stringify({ contacts: [{ id: 'c1', name: 'From the backup' }], settings }),
      })
    )

  it('is refused before anything changes', async () => {
    await addDeal()
    const res = await restore({ locale: 'en_US' })
    assert.equal(res.status, 400)
    assert.match((await res.json()).error, /settings\.locale \(Unknown locale\)\. Nothing was changed/)
    assert.equal((await repo.getWorkspaceData()).deals.length, 1)
  })

  it('leaves the locale alone when it is empty', async () => {
    assert.equal((await restore({ locale: '', currency: 'EUR', currencySymbol: '€' })).status, 200)
    const settings = await repo.getWorkspaceSettings()
    assert.deepEqual([settings?.locale, settings?.currency], ['cs-CZ', 'EUR'])
  })

  it('cannot half-restore: a failure in the settings brings the data back', async () => {
    await addDeal()
    const settings = { get operatorName(): string { throw new Error('broken') } }
    await assert.rejects(repo.restoreWorkspaceData({ contacts: [{ id: 'c1', name: 'X' } as never], settings }))
    assert.equal((await repo.getWorkspaceData()).deals.length, 1)
  })

  it('already saved by an older version no longer breaks the app', async () => {
    await db.updateTable('workspace_settings').set({ locale: 'en_US' }).execute()
    const settings = await repo.getWorkspaceSettings()
    assert.equal(formatMoney(1500, settings!), '1,500 Kč')
  })
})

describe('today for agents', () => {
  it('is the date where the operator is', () => {
    const at = new Date('2026-12-23T23:30:00Z')
    assert.equal(getDateString(todayIn('Europe/Prague', at)), '2026-12-24')
    assert.equal(getDateString(todayIn('America/New_York', at)), '2026-12-23')
    assert.equal(todayIn(undefined, at), at)
    assert.equal(todayIn('Not/AZone', at), at)
  })

  it('follows the time zone the browser reported', async () => {
    // 25 hours apart, so they never share a date
    const dates: string[] = []
    for (const timeZone of ['Pacific/Kiritimati', 'Pacific/Niue']) {
      assert.equal((await updateWorkspaceSettingsAction({ timeZone })).success, true)
      const expected = getDateString(todayIn(timeZone))
      assert.equal((await run('get_today')).date, expected)
      const deal = await addDeal()
      const saved = await run('set_next_action', { id: deal.id, next: 'Call', nextDueDate: 'today' })
      assert.equal(saved.nextDueDate, expected)
      const noted = await run('add_note', { id: deal.id, text: 'Hi' })
      assert.equal(noted.notes, `**${expected}** Hi`)
      dates.push(expected)
    }
    assert.notEqual(dates[0], dates[1])
    assert.equal((await updateWorkspaceSettingsAction({ timeZone: 'Mars/Base' })).success, false)
  })
})

describe('updatedSince', () => {
  it('compares times, not text', async () => {
    const deal = await addDeal()
    const changed = Date.parse((await repo.getDealById(deal.id))!.updatedAt!)
    const inPlus5 = (ms: number) => new Date(ms + 5 * 3600_000).toISOString().replace('Z', '+05:00')
    const count = async (updatedSince: string) => (await run('list_deals', { updatedSince })).items.length
    assert.equal(await count(inPlus5(changed - 3600_000)), 1, 'an hour ago, written in another zone')
    assert.equal(await count(inPlus5(changed + 3600_000)), 0)
    assert.equal(await count(new Date(changed).toISOString()), 0, 'only later changes')
    assert.equal(await count(new Date(changed - 1000).toISOString().replace('Z', '')), 1, 'no zone means UTC')
    assert.equal(await count('2020-01-01'), 1)
  })

  it('refuses what is not a date', async () => {
    for (const updatedSince of ['banana', '1', '2026-12-23T10:00:00 05:00']) await assert.rejects(run('list_deals', { updatedSince }), /ISO timestamp/)
  })
})
