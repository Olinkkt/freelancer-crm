import test from 'node:test'
import assert from 'node:assert/strict'
import { GET, POST } from '@/app/api/backup/route'
import { createSessionToken } from '@/lib/auth/session'
import { createApiToken } from '@/lib/db/api-tokens'
import { db } from '@/lib/db/client'
import * as repo from '@/lib/db/repository'

test('Backup & Restore API (/api/backup)', async (t) => {
  const secret = 'test-secret-backup-endpoint-32chars!!'
  process.env.AUTH_SECRET = secret

  t.after(async () => {
    delete process.env.AUTH_SECRET
    await db.deleteFrom('api_tokens').execute()
  })

  await t.test('returns 401 when unauthenticated', async () => {
    const unauthedReq = new Request('http://localhost:3000/api/backup', {
      method: 'GET',
    })
    const res = await GET(unauthedReq)
    assert.equal(res.status, 401)
  })

  await t.test('exports complete JSON workspace snapshot when authenticated', async () => {
    const token = createSessionToken()
    const authedReq = new Request('http://localhost:3000/api/backup', {
      method: 'GET',
      headers: {
        Cookie: `crm_operator_session=${encodeURIComponent(token)}`,
      },
    })
    const res = await GET(authedReq)
    assert.equal(res.status, 200)
    assert.equal(res.headers.get('content-type'), 'application/json')
    assert.match(res.headers.get('content-disposition') || '', /attachment; filename="freelancer-crm-backup-/)

    const data = await res.json()
    assert.equal(data.version, '1.0')
    assert.ok(Array.isArray(data.deals))
    assert.equal(data.companies, undefined)
    assert.ok(Array.isArray(data.contacts))
    assert.equal(data.activities, undefined)
    assert.ok(Array.isArray(data.followUps))
  })

  const restore = (body: unknown) =>
    POST(
      new Request('http://localhost:3000/api/backup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: `crm_operator_session=${encodeURIComponent(createSessionToken())}` },
        body: JSON.stringify(body),
      })
    )
  const backupWith = (deal: Record<string, unknown>) => ({
    version: '1.0',
    deals: [{ id: 'd1', title: 'Shop', contactName: 'Jana', stage: 'Build', value: '1', rawAmount: 1, ...deal }],
    contacts: [],
    followUps: [],
  })

  await t.test('refuses a backup with a damaged task or invoice and changes nothing', async () => {
    assert.equal((await restore(backupWith({ title: 'Before' }))).status, 200)
    for (const damage of [
      { deliverables: [null] },
      { deliverables: ['Logo'] },
      { deliverables: [{ id: 't' }] },
      { invoices: [null] },
      { invoices: [{ id: 'i', label: 'Deposit', amount: 'lots' }] },
    ]) {
      const res = await restore(backupWith(damage))
      assert.equal(res.status, 400, JSON.stringify(damage))
      assert.match((await res.json()).error, /damaged at deals\.0\.(deliverables|invoices)\.0.*Nothing was changed/)
      assert.equal((await repo.getDealById('d1'))?.title, 'Before')
    }
  })

  await t.test('still takes tasks and invoices from an older or untidy backup', async () => {
    const res = await restore(
      backupWith({
        deliverables: [{ id: 't', title: 'Logo', status: 'Someday', description: null }],
        invoices: [{ id: 'i', label: 'Deposit', amount: 500, status: 'Paid', dueDate: null }],
      })
    )
    assert.equal(res.status, 200)
    const deal = await repo.getDealById('d1')
    assert.equal(deal?.deliverables?.[0].status, 'Pending')
    assert.equal(deal?.invoices?.[0].status, 'Paid')
  })

  await t.test('a workspace that already holds a damaged task loads', async () => {
    await db.updateTable('deals').set({ deliverables: '[null,{"id":"t","title":"Logo","status":"Pending"}]', invoices: '{}' }).where('id', '=', 'd1').execute()
    const deal = (await repo.getWorkspaceData()).deals.find((d) => d.id === 'd1')
    assert.deepEqual(deal?.deliverables?.map((i) => i.title), ['Logo'])
    assert.deepEqual(deal?.invoices, [])
  })

  await t.test('restores workspace from JSON snapshot when authenticated', async () => {
    const token = createSessionToken()
    const snapshot = {
      version: '1.0',
      deals: [
        {
          id: 'deal-backup-1',
          title: 'Restored Test Deal',
          contactName: 'Backup Corp',
          value: '45 000 Kč',
          rawAmount: 45000,
          stage: 'Closed',
          next: 'Begin kickoff',
          color: 'blue',
          deliverables: [
            { id: 'del-1', title: 'Audit Scope', status: 'Done', clientSignOff: true },
          ],
        },
      ],
      // Legacy key from pre-v5 backups: must be accepted and ignored
      companies: [
        {
          id: 'comp-backup-1',
          name: 'Backup Corp',
          type: 'Direct Client',
          dealsCount: 1,
          pipelineVal: '45 000 Kč',
        },
      ],
      contacts: [],
      activities: [],
      followUps: [],
    }

    const restoreReq = new Request('http://localhost:3000/api/backup', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `crm_operator_session=${encodeURIComponent(token)}`,
      },
      body: JSON.stringify(snapshot),
    })

    const res = await POST(restoreReq)
    assert.equal(res.status, 200)
    const json = await res.json()
    assert.equal(json.success, true)
    assert.equal(json.restored.dealsCount, 1)

    // Verify database has restored deal
    const workspace = await repo.getWorkspaceData()
    const restored = workspace.deals.find((d) => d.id === 'deal-backup-1')
    assert.ok(restored)
    assert.equal(restored.contactName, 'Backup Corp')
    assert.ok(restored.contactId)
    assert.equal(restored.stage, 'Closed')
    assert.equal(restored.deliverables?.[0]?.title, 'Audit Scope')
  })

  await t.test('rejects empty backup with 400 and preserves existing workspace data', async () => {
    const token = createSessionToken()

    // Database currently contains 'deal-backup-1' from previous test
    const beforeRestore = await repo.getWorkspaceData()
    assert.ok(beforeRestore.deals.length > 0)

    // 1. Attempt restore with empty object {}
    const emptyReq1 = new Request('http://localhost:3000/api/backup', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `crm_operator_session=${encodeURIComponent(token)}`,
      },
      body: JSON.stringify({}),
    })

    const res1 = await POST(emptyReq1)
    assert.equal(res1.status, 400)
    const json1 = await res1.json()
    assert.match(json1.error, /Nothing was changed/)

    // 2. Attempt restore with explicit empty arrays
    const emptyReq2 = new Request('http://localhost:3000/api/backup', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `crm_operator_session=${encodeURIComponent(token)}`,
      },
      body: JSON.stringify({
        version: '1.0',
        deals: [],
        companies: [],
        contacts: [],
        activities: [],
        followUps: [],
      }),
    })

    const res2 = await POST(emptyReq2)
    assert.equal(res2.status, 400)

    // 3. Verify workspace data was NOT wiped
    const afterRestore = await repo.getWorkspaceData()
    assert.equal(afterRestore.deals.length, beforeRestore.deals.length)
    assert.equal(afterRestore.deals[0].id, 'deal-backup-1')
  })

  await t.test('takes API tokens: read to download, write to restore, never the passcode', async () => {
    const reader = (await createApiToken({ name: 'backup-reader', scopes: ['read'] })).plaintext
    const bearer = (value: string, method = 'GET') =>
      new Request('http://localhost:3000/api/backup', {
        method,
        headers: { Authorization: `Bearer ${value}`, 'Content-Type': 'application/json' },
        body: method === 'POST' ? JSON.stringify({ version: '1.0', deals: [] }) : undefined,
      })
    assert.equal((await GET(bearer(reader))).status, 200)
    assert.equal((await POST(bearer(reader, 'POST'))).status, 403)
    assert.equal((await GET(bearer(secret))).status, 401)
  })
})
