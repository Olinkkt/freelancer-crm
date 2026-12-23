import { describe, it, before, beforeEach, afterEach, after } from 'node:test'
import assert from 'node:assert/strict'
import { unwrap } from '../lib/action-result'
import { db } from '@/lib/db/client'
import * as repo from '@/lib/db/repository'
import { ensureDbInitialized } from '@/lib/db/init'
import {
  getAuthStatus,
  loginOperator,
  claimWorkspaceAction,
  updateWorkspaceSettingsAction,
} from '@/app/actions/auth'
import {
  fetchWorkspaceData,
  createDealAction,
  updateDealAction,
  deleteDealAction,
  moveDealStageAction,
  changeInvoiceAction,
  changeTaskAction,
  updateDealNotesAction,
  createContactAction,
  updateContactAction,
  toggleFollowUpAction,
  updateFollowUpAction,
} from '@/app/actions/crm'

describe('Server Actions Integration', () => {
  const originalSecret = process.env.AUTH_SECRET

  before(async () => {
    await ensureDbInitialized()
  })

  after(async () => {
    await db.deleteFrom('follow_ups').execute()
    await db.deleteFrom('deals').execute()
    await db.deleteFrom('contacts').execute()
  })

  beforeEach(async () => {
    await db.deleteFrom('follow_ups').execute()
    await db.deleteFrom('deals').execute()
    await db.deleteFrom('contacts').execute()
  })

  afterEach(() => {
    process.env.AUTH_SECRET = originalSecret
  })

  describe('Auth Gated Mode (AUTH_SECRET is set)', () => {
    beforeEach(() => {
      process.env.AUTH_SECRET = 'secure-key-999'
    })

    it('getAuthStatus reports required=true and authenticated=false without session', async () => {
      const status = await getAuthStatus()
      assert.equal(status.required, true)
      assert.equal(status.authenticated, false)
    })

    it('loginOperator rejects incorrect passcode without setting cookie', async () => {
      const result = await loginOperator('wrong-passcode')
      assert.equal(result.success, false)
      assert.equal(result.error, 'Incorrect operator passcode.')
    })

    it('rejects CRM server actions with Unauthorized error when unauthenticated', async () => {
      await assert.rejects(
        () => unwrap(fetchWorkspaceData()),
        /Unauthorized: Please authenticate to access workspace/
      )

      await assert.rejects(
        () =>
          unwrap(createDealAction({
            title: 'Hacked Deal',
            contactName: 'EvilCorp',
            value: '1000 Kč',
            rawAmount: 1000,
            stage: 'Lead',
            next: 'Call',
            color: 'blue',
          })),
        /Unauthorized: Please authenticate to access workspace/
      )
    })
  })

  describe('Open Workspace Mode (AUTH_SECRET is unset)', () => {
    beforeEach(() => {
      delete process.env.AUTH_SECRET
    })

    it('getAuthStatus reports required=false and authenticated=true', async () => {
      const status = await getAuthStatus()
      assert.equal(status.required, false)
      assert.equal(status.authenticated, true)
    })

    it('loginOperator returns success=true immediately', async () => {
      const res = await loginOperator('')
      assert.equal(res.success, true)
    })

    it('allows all CRM server actions without restrictions', async () => {
      // 1. Create deal action
      const deal = await unwrap(createDealAction({
        title: 'Ecommerce Redesign',
        contactName: 'RetailHub',
        value: '120 000 Kč',
        rawAmount: 120000,
        stage: 'Lead',
        next: 'Demo call',
        color: 'blue',
      }))
      assert.ok(deal.id)
      assert.equal(deal.title, 'Ecommerce Redesign')

      // 2. Fetch workspace action
      const workspace = await unwrap(fetchWorkspaceData())
      assert.equal(workspace.deals.length, 1)

      // 3. Move stage action
      const moved = await unwrap(moveDealStageAction(deal.id, 'Closed'))
      assert.ok(moved)
      assert.equal(moved.stage, 'Closed')

      // 3b. PM stages, checklist, and bad stage input
      const deposit = await unwrap(moveDealStageAction(deal.id, 'Deposit'))
      assert.equal(deposit?.stage, 'Deposit')
      await assert.rejects(() => unwrap(moveDealStageAction(deal.id, 'Paid' as any)))
      const withChecklist = await unwrap(
        changeTaskAction(deal.id, { type: 'add', task: { id: 'p1', title: 'Brand assets', status: 'Done', section: 'podklady' } })
      )
      assert.equal(withChecklist?.deliverables?.[0]?.status, 'Done')
      await assert.rejects(() => unwrap(changeTaskAction(deal.id, { type: 'add', task: { id: 'x', title: '', status: 'Done' } })))

      // 4. Update deal action
      const updated = await unwrap(updateDealAction({
        ...deal,
        title: 'Ecommerce Redesign Pro',
        stage: 'Closed',
      }))
      assert.equal(updated.title, 'Ecommerce Redesign Pro')

      // 5. Create contact action
      const contact = await unwrap(createContactAction({
        name: 'George Retail',
        email: 'george@retailhub.com',
        deals: 1,
        lastTouch: 'Today',
        color: 'blue',
      }))
      assert.ok(contact.id)

      // 6. Seed a follow-up
      const created = await repo.syncTodos(['Send invoice #1'], 'RetailHub', deal.id)
      assert.equal(created.length, 1)

      // 7. Toggle follow up action
      const toggled = await unwrap(toggleFollowUpAction(created[0].id))
      assert.equal(toggled, true)

      // 8. Add another follow-up
      const todos = await repo.syncTodos(['Prepare kickoff meeting'], 'RetailHub', deal.id)
      assert.equal(todos.length, 1)

      // 9. Delete deal action
      const deleted = await unwrap(deleteDealAction(deal.id))
      assert.equal(deleted, true)
    })
  })

  describe('Changes to something that is gone', () => {
    beforeEach(() => {
      delete process.env.AUTH_SECRET
    })

    it('come back as an error with a readable message', async () => {
      assert.deepEqual(await moveDealStageAction('gone', 'Closed'), { ok: false, error: 'Deal not found' })
      assert.deepEqual(await updateDealNotesAction('gone', 'x', ''), { ok: false, error: 'Deal not found' })
      assert.deepEqual(await changeTaskAction('gone', { type: 'delete', id: 'x' }), { ok: false, error: 'Deal not found' })
      assert.deepEqual(await deleteDealAction('gone'), { ok: false, error: 'Deal not found' })
      assert.deepEqual(await toggleFollowUpAction('gone'), { ok: false, error: 'Follow-up not found' })
      const followUp = { id: 'gone', day: 'Today', company: 'Jana', action: 'Ping', time: '', tone: 'normal' as const }
      assert.deepEqual(await updateFollowUpAction(followUp), { ok: false, error: 'Follow-up not found' })
    })
  })

  describe('Saving while an agent changes the same deal', () => {
    beforeEach(() => {
      delete process.env.AUTH_SECRET
    })

    const seed = () =>
      unwrap(
        createDealAction({
          title: 'Site',
          contactName: 'Jana',
          value: '1 000 Kč',
          rawAmount: 1000,
          stage: 'Build',
          next: 'Call',
          nextDueDate: '2026-12-01',
          color: 'green',
          notes: 'Brief',
          deliverables: [{ id: 't1', title: 'Homepage', status: 'Pending', column: 'todo' }],
        })
      )

    it('the form changes only the fields it sends', async () => {
      const deal = await seed()
      await repo.moveDealStage(deal.id, 'Revisions')
      await unwrap(changeTaskAction(deal.id, { type: 'add', task: { id: 't2', title: 'From the agent', status: 'Pending' } }))

      const saved = await unwrap(updateDealAction({ id: deal.id, title: 'Site v2' }))
      assert.equal(saved.title, 'Site v2')
      assert.equal(saved.stage, 'Revisions')
      assert.equal(saved.next, 'Call')
      assert.equal(saved.rawAmount, 1000)
      assert.equal(saved.color, 'green')
      assert.equal(saved.contactName, 'Jana')
      assert.deepEqual(saved.deliverables?.map((t) => t.id), ['t1', 't2'])
    })

    it('a field sent as undefined is cleared', async () => {
      const deal = await seed()
      const saved = await unwrap(updateDealAction({ id: deal.id, next: '', nextDueDate: undefined, waiting: true }))
      assert.equal(saved.nextDueDate, undefined)
      assert.equal(saved.waiting, true)
      assert.ok(saved.waitingSince)
    })

    it('a task change leaves the other tasks alone', async () => {
      const deal = await seed()
      await unwrap(changeTaskAction(deal.id, { type: 'add', task: { id: 't2', title: 'From the agent', status: 'Pending' } }))
      const saved = await unwrap(changeTaskAction(deal.id, { type: 'move', id: 't1', column: 'done' }))
      assert.deepEqual(saved.deliverables?.map((t) => [t.id, t.status]).sort(), [['t1', 'Done'], ['t2', 'Pending']])
      const gone = await changeTaskAction(deal.id, { type: 'edit', id: 'nope', title: 'X' })
      assert.deepEqual(gone, { ok: false, error: 'Task not found' })
    })

    it('notes keep what was added meanwhile', async () => {
      const deal = await seed()
      await repo.updateDeal({ id: deal.id, notes: 'Brief\n\n**2026-12-01** Agent: call done' })
      const saved = await unwrap(updateDealNotesAction(deal.id, 'Brief, with a blog', 'Brief'))
      assert.match(saved.notes!, /Brief, with a blog/)
      assert.match(saved.notes!, /Agent: call done/)
      const form = await unwrap(updateDealAction({ id: deal.id, notes: 'Short brief' }, 'Brief'))
      assert.match(form.notes!, /Agent: call done/)
    })

    it('many changes at once all land', async () => {
      const deal = await seed()
      await Promise.all(
        Array.from({ length: 20 }, (_, i) =>
          i % 2
            ? unwrap(changeTaskAction(deal.id, { type: 'add', task: { id: `n${i}`, title: `Task ${i}`, status: 'Pending' } }))
            : unwrap(changeInvoiceAction(deal.id, { type: 'add', id: `i${i}`, fields: { type: 'Progress', label: `Part ${i}`, amount: i, status: 'Draft' } }))
        )
      )
      const saved = await repo.getDealById(deal.id)
      assert.equal(saved?.deliverables?.length, 11)
      assert.equal(saved?.invoices?.length, 10)
    })

    it('an invoice can be added, paid and deleted', async () => {
      const deal = await seed()
      const fields = { type: 'Deposit', label: 'Deposit', amount: 500.5, status: 'Sent' } as const
      const added = await unwrap(changeInvoiceAction(deal.id, { type: 'add', id: 'inv1', fields }))
      assert.equal(added.invoices?.[0].percentage, 50)
      const paid = await unwrap(changeInvoiceAction(deal.id, { type: 'edit', id: 'inv1', fields: { status: 'Paid' } }))
      assert.equal(paid.invoices?.[0].amount, 500.5)
      assert.ok(paid.invoices?.[0].paidAt)
      const none = await unwrap(changeInvoiceAction(deal.id, { type: 'delete', id: 'inv1' }))
      assert.deepEqual(none.invoices, [])
    })

    it('a client edit changes only the fields it sends', async () => {
      const deal = await seed()
      await repo.updateContact({ id: deal.contactId!, phone: '+420 1' })
      const saved = await unwrap(updateContactAction({ id: deal.contactId!, name: 'Jana Nová' }))
      assert.equal(saved.phone, '+420 1')
      assert.equal((await repo.getDealById(deal.id))?.contactName, 'Jana Nová')
    })
  })

  describe('First-Run Setup Wizard & Workspace Settings', () => {
    beforeEach(async () => {
      delete process.env.AUTH_SECRET
      await db.deleteFrom('workspace_settings').execute()
    })

    it('reports a workspace that other devices can open without a passcode', async (t) => {
      t.after(() => delete process.env.PUBLIC_URL)
      const open = async (url: string) => {
        process.env.PUBLIC_URL = url
        return (await getAuthStatus()).openToNetwork
      }
      for (const url of ['http://localhost:3000', 'http://127.0.0.1:3000', 'http://[::1]:3000']) assert.equal(await open(url), false, url)
      for (const url of ['http://192.168.1.10:3000', 'https://crm.example.com', 'http://127.example.com']) assert.equal(await open(url), true, url)
      process.env.AUTH_SECRET = 'a-secret-that-protects-it'
      assert.equal(await open('https://crm.example.com'), false)
      delete process.env.AUTH_SECRET
    })

    it('claims workspace and locks it from subsequent claims', async () => {
      let status = await getAuthStatus()
      assert.equal(status.isSetupComplete, false)

      // First run claim
      const claimRes = await claimWorkspaceAction({
        operatorName: 'Alex River',
        operatorEmail: 'alex@river.dev',
        operatorRole: 'Mobile Architect',
        currency: 'EUR',
        currencySymbol: '€',
        locale: 'de-DE',
        passcode: 'mypass123',
      })

      assert.equal(claimRes.success, true)
      assert.equal(claimRes.settings?.operatorName, 'Alex River')
      assert.equal(claimRes.settings?.currency, 'EUR')
      assert.equal(claimRes.settings?.currencySymbol, '€')

      // Verification: Setup is now marked complete
      status = await getAuthStatus()
      assert.equal(status.isSetupComplete, true)
      // The passcode locks it, and a locked workspace gives away nothing but the name
      assert.equal(status.required, true)
      assert.equal(status.operatorName, 'Alex River')
      assert.equal(status.settings, undefined)

      // Second claim attempt should fail
      const secondClaim = await claimWorkspaceAction({
        operatorName: 'Intruder',
        operatorEmail: 'intruder@bad.com',
        currency: 'USD',
        currencySymbol: '$',
        locale: 'en-US',
      })
      assert.equal(secondClaim.success, false)
      assert.equal(secondClaim.error, 'Workspace is already claimed.')
    })

    it('settings cannot be changed before the workspace is claimed', async () => {
      const res = await updateWorkspaceSettingsAction({ operatorName: 'Nobody' })
      assert.equal(res.success, false)
      assert.equal((await getAuthStatus()).isSetupComplete, false)
    })

    it('updates workspace settings when authenticated', async () => {
      // Claim initial
      await claimWorkspaceAction({
        operatorName: 'Taylor Swift',
        operatorEmail: 'taylor@music.com',
        currency: 'USD',
        currencySymbol: '$',
        locale: 'en-US',
      })

      // Update settings
      const updateRes = await updateWorkspaceSettingsAction({
        operatorRole: 'Lead Producer & Songwriter',
        currency: 'GBP',
        currencySymbol: '£',
      })

      assert.equal(updateRes.success, true)
      assert.equal(updateRes.settings?.operatorRole, 'Lead Producer & Songwriter')
      assert.equal(updateRes.settings?.currency, 'GBP')
      assert.equal(updateRes.settings?.currencySymbol, '£')
    })

    it('requires valid AUTH_SECRET setup token when AUTH_SECRET is set', async () => {
      process.env.AUTH_SECRET = 'admin-guard-secret'

      // Attempt claim without setupToken
      const failedClaim = await claimWorkspaceAction({
        operatorName: 'Unauthorized Claimer',
        operatorEmail: 'unauth@bad.com',
        currency: 'USD',
        currencySymbol: '$',
        locale: 'en-US',
      })
      assert.equal(failedClaim.success, false)
      assert.match(failedClaim.error || '', /AUTH_SECRET.*required/i)

      // Attempt claim with wrong setupToken
      const wrongClaim = await claimWorkspaceAction({
        operatorName: 'Unauthorized Claimer',
        operatorEmail: 'unauth@bad.com',
        currency: 'USD',
        currencySymbol: '$',
        locale: 'en-US',
        setupToken: 'wrong-secret',
      })
      assert.equal(wrongClaim.success, false)

      // Successful claim with correct setupToken
      const okClaim = await claimWorkspaceAction({
        operatorName: 'Authorized Admin',
        operatorEmail: 'admin@correct.com',
        currency: 'USD',
        currencySymbol: '$',
        locale: 'en-US',
        setupToken: 'admin-guard-secret',
      })
      assert.equal(okClaim.success, true)
    })
  })
})
