import { after, before, beforeEach, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { claimWorkspaceAction, loginOperator, updateWorkspaceSettingsAction } from '@/app/actions/auth'
import { OPERATIONS_BY_NAME } from '@/lib/api/operations'
import { runOperation } from '@/lib/api/run'
import { checkIsAuthenticated, createSessionToken, hashPasscode } from '@/lib/auth/session'
import { generateIcsCalendar } from '@/lib/calendar/ical-generator'
import { db } from '@/lib/db/client'
import * as repo from '@/lib/db/repository'

const originalSecret = process.env.AUTH_SECRET
const clear = async () => {
  for (const table of ['deals', 'contacts', 'workspace_settings', 'api_audit_log'] as const) await db.deleteFrom(table).execute()
}
const profile = { operatorName: 'T', operatorEmail: 't@example.com', currency: 'CZK', currencySymbol: 'Kč', locale: 'cs-CZ' }
const addClient = (name: string, email = '') => repo.createContact({ name, email } as Parameters<typeof repo.createContact>[0])
const newDeal = { title: 'Site', value: '1', rawAmount: 1000, stage: 'Lead', next: 'Call', color: 'blue' } as const

const createDeal = async (input: object, dryRun = false) => {
  const op = OPERATIONS_BY_NAME.get('create_deal')!
  const ctx = { principal: { kind: 'operator' as const, scopes: ['read' as const, 'write' as const] }, via: 'rest' as const, dryRun }
  return (await runOperation(op, { title: 'Site', next: 'Call', nextDueDate: 'today', ...input }, ctx)).result as any
}

before(() => repo.getWorkspaceSettings())
beforeEach(async () => {
  delete process.env.AUTH_SECRET
  await clear()
})
after(async () => {
  if (originalSecret === undefined) delete process.env.AUTH_SECRET
  else process.env.AUTH_SECRET = originalSecret
  await clear()
})

describe('clients who share a name', () => {
  it('a name does not beat a different email', async () => {
    const jana = await addClient('Jana Novak', 'jana@a.com')
    const deal = await createDeal({ contactName: 'Jana Novak', contactEmail: 'other@b.com' })
    assert.notEqual(deal.contactId, jana.id)
    assert.equal(deal.contactEmail, 'other@b.com')
    assert.equal((await createDeal({ contactName: 'X', contactEmail: 'JANA@a.com' })).contactId, jana.id)
    // One person, whose email the CRM doesn't have yet
    const petr = await addClient('Petr')
    assert.equal((await createDeal({ contactName: 'petr', contactEmail: 'petr@a.com' })).contactId, petr.id)
  })

  it('a shared name is refused with the ids, also in a dry run', async () => {
    const [a, b] = [await addClient('Jan Novak', 'jan1@a.com'), await addClient('Jan Novak', 'jan2@b.com')]
    for (const dryRun of [false, true]) {
      await assert.rejects(createDeal({ contactName: 'jan novak' }, dryRun), (err: any) => {
        assert.equal(err.code, 'conflict')
        assert.ok(err.hint.includes(a.id) && err.hint.includes(b.id))
        return true
      })
    }
    await assert.rejects(repo.createDeal({ ...newDeal, contactName: 'Jan Novak' }), /Several clients are named/)
    assert.equal((await createDeal({ contactId: b.id })).contactEmail, 'jan2@b.com')
  })

  it('an old deal without a client id can still be edited and restored', async () => {
    const a = await addClient('Jan Novak', 'jan1@a.com')
    const deal = await repo.createDeal({ ...newDeal, contactId: a.id, contactName: a.name })
    await addClient('Jan Novak', 'jan2@b.com')
    await db.updateTable('deals').set({ contact_id: null, contact_email: null }).execute()
    assert.equal((await repo.updateDeal({ id: deal.id, title: 'New title' }))?.title, 'New title')

    await repo.restoreWorkspaceData({
      contacts: [{ id: 'c1', name: 'Jan Novak' }, { id: 'c2', name: 'Jan Novak' }] as never,
      deals: [{ ...newDeal, id: 'd1', contactName: 'Jan Novak' }],
    })
    assert.equal((await repo.getWorkspaceData()).deals.length, 1)
  })
})

it('the calendar feed holds no notes and no money', () => {
  const ics = generateIcsCalendar({
    deals: [{ ...newDeal, id: 'd1', contactName: 'Jana', value: '45 000 Kč', nextDueDate: '2026-12-24', notes: 'Private remark' }],
  })
  assert.match(ics, /Deal: Site/)
  assert.doesNotMatch(ics, /Private remark|45 000|Value|Notes/)
})

describe('passcode', () => {
  it('needs 8 characters when it is set, not when it is used', async () => {
    const refused = await claimWorkspaceAction({ ...profile, passcode: ' 1234567 ' })
    assert.match(refused.error ?? '', /at least 8 characters/)
    assert.equal(await repo.getWorkspaceSettings(), null)

    await repo.claimWorkspace({ ...profile, passcodeHash: hashPasscode('1') })
    assert.equal((await loginOperator('1')).success, true)
  })

  it('is refused in Settings when short, and blank keeps the current one', async () => {
    await repo.claimWorkspace(profile)
    assert.equal((await updateWorkspaceSettingsAction({ newPasscode: 'short' })).success, false)
    assert.equal((await updateWorkspaceSettingsAction({ newPasscode: '' })).success, true)
    assert.equal((await repo.getWorkspaceSettings())?.passcodeHash, null)
    assert.equal((await updateWorkspaceSettingsAction({ newPasscode: 'long enough' })).success, true)
    assert.ok((await repo.getWorkspaceSettings())?.passcodeHash)
  })

  it('ends every session when it changes, also with AUTH_SECRET', async () => {
    process.env.AUTH_SECRET = 'server-secret'
    const signedIn = (token: string) =>
      checkIsAuthenticated(new Request('http://localhost/', { headers: { cookie: `crm_operator_session=${encodeURIComponent(token)}` } }))
    await repo.claimWorkspace(profile)
    const before = createSessionToken()
    assert.equal(await signedIn(before), true)

    const passcodeHash = hashPasscode('first passcode')
    await repo.updateWorkspaceSettings({ passcodeHash })
    assert.equal(await signedIn(before), false)
    const second = createSessionToken(`server-secret:${passcodeHash}`)
    assert.equal(await signedIn(second), true)

    await repo.updateWorkspaceSettings({ passcodeHash: hashPasscode('second passcode') })
    assert.equal(await signedIn(second), false)
  })
})
