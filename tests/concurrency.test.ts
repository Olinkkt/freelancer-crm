import { describe, it, after } from 'node:test'
import assert from 'node:assert/strict'
import { sql } from 'kysely'
import { db } from '@/lib/db/client'
import { ensureDbInitialized } from '@/lib/db/init'
import * as repo from '@/lib/db/repository'
import { mergeNotes } from '@/lib/merge-notes'
import { applyTaskChange, editedText } from '@/lib/tasks'
import type { DeliverableItem } from '@/lib/crm-types'

describe('the database under parallel use', () => {
  after(async () => {
    for (const table of ['follow_ups', 'deals', 'contacts', 'workspace_settings'] as const) await db.deleteFrom(table).execute()
  })

  it('parallel first requests share one initialisation', async () => {
    await Promise.all(Array.from({ length: 8 }, () => ensureDbInitialized()))
    await ensureDbInitialized(true)
  })

  it('waits for a lock on every connection, also after a transaction', async () => {
    const timeout = async () => Object.values((await sql<Record<string, number>>`PRAGMA busy_timeout`.execute(db)).rows[0])[0]
    assert.equal(await timeout(), 5000)
    await db.transaction().execute((trx) => trx.selectFrom('deals').select('id').execute())
    assert.equal(await timeout(), 5000)
  })

  it('a write waits for a running transaction, and a failed one lets the next go', async () => {
    const order: string[] = []
    const slow = db.transaction().execute(async (trx) => {
      await trx.deleteFrom('contacts').where('id', '=', 'x').execute()
      await new Promise((r) => setTimeout(r, 30))
      order.push('transaction')
      throw new Error('stop')
    })
    const write = db.deleteFrom('contacts').where('id', '=', 'y').execute().then(() => order.push('write'))
    await assert.rejects(slow, /stop/)
    await write
    assert.deepEqual(order, ['transaction', 'write'])
  })

  it('a new currency rewrites stored amounts, invoices too', async () => {
    await repo.claimWorkspace({ operatorName: 'T', operatorEmail: 't@example.com', currency: 'CZK', currencySymbol: 'Kč', locale: 'cs-CZ' })
    const deal = await repo.createDeal({
      title: 'Site', contactName: 'Jana', value: '', rawAmount: 60000, stage: 'Build', next: 'Call', color: 'green',
      invoices: [{ id: 'i', type: 'Deposit', label: 'Deposit', amount: 1500.5, formattedAmount: '1 500,50 Kč', percentage: 3, status: 'Sent' }],
    })
    assert.equal(deal.value, '60 000 Kč')
    await repo.updateWorkspaceSettings({ currency: 'USD', currencySymbol: '$', locale: 'en-US' })
    const after = await repo.getDealById(deal.id)
    assert.equal(after?.value, '$60,000')
    assert.equal(after?.invoices?.[0].formattedAmount, '$1,500.50')
    assert.equal(after?.rawAmount, 60000)
  })
})

describe('merging notes', () => {
  it('keeps both edits when they are in different places', () => {
    assert.equal(mergeNotes('one\ntwo\nthree', 'ONE\ntwo\nthree', 'one\ntwo\nthree\nfour'), 'ONE\ntwo\nthree\nfour')
    assert.equal(mergeNotes('one\ntwo\nthree', 'one\ntwo\nthree!', '0\none\ntwo\nthree'), '0\none\ntwo\nthree!')
  })

  it('keeps both texts when they touch', () => {
    assert.equal(mergeNotes('Brief', 'Brief and mine', 'Brief\n\nAgent'), 'Brief and mine\n\nAgent')
    assert.equal(mergeNotes('', 'mine', 'agent'), 'mine\n\nagent')
  })

  it('keeps both versions of a line whole when both changed it', () => {
    assert.equal(mergeNotes('Budget: 1000', 'Budget: 2000', 'Budget: 1500'), 'Budget: 2000\n\nBudget: 1500')
    assert.equal(mergeNotes('Plan', 'Plan\n\nlogo ok', 'Plan\n\nok'), 'Plan\n\nlogo ok\n\nok')
  })

  it('gives the same result when the same save arrives twice', () => {
    const once = mergeNotes('Brief', 'Brief, typed', 'Brief\n\nAgent')
    assert.equal(once, 'Brief, typed\n\nAgent')
    assert.equal(mergeNotes('Brief', 'Brief, typed', once), once)
  })

  it('does not confuse neighbouring lines', () => {
    const base = '- [ ] logo\n- [ ] copy\n- [ ] fonts'
    assert.equal(mergeNotes(base, '- [x] logo\n- [ ] copy\n- [ ] fonts', '- [ ] logo\n- [x] copy\n- [ ] fonts'), '- [x] logo\n- [x] copy\n- [ ] fonts')
    assert.equal(mergeNotes(base, `${base}\n- [ ] mine`, `${base}\n- [ ] agent`), `${base}\n- [ ] mine\n- [ ] agent`)
  })

  it('never drops a line either side wrote, whatever they changed', () => {
    // A fixed seed, so a failure can be repeated
    let seed = 7
    const random = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648
      return Math.floor((seed / 2147483648) * n)
    }
    const change = (lines: string[], who: string) => {
      const out = [...lines]
      for (let i = 0; i < 1 + random(4); i++) {
        const at = random(out.length + 1)
        out.splice(at, random(3), ...Array.from({ length: random(3) }, () => `${who}${random(1000)}`))
      }
      return out
    }
    for (let round = 0; round < 3000; round++) {
      const base = Array.from({ length: random(8) }, () => ['', 'a', 'b', 'c', 'd'][random(5)])
      const mine = change(base, 'mine')
      const theirs = change(base, 'theirs')
      const merged = mergeNotes(base.join('\n'), mine.join('\n'), theirs.join('\n')).split('\n')
      for (const line of [...mine, ...theirs]) {
        if (/^(mine|theirs)/.test(line)) assert.ok(merged.includes(line), JSON.stringify({ base, mine, theirs, merged }))
      }
    }
  })

  it('does nothing when only one side changed', () => {
    assert.equal(mergeNotes('a', 'b', 'a'), 'b')
    assert.equal(mergeNotes('a', 'a', 'b'), 'b')
    assert.equal(mergeNotes('a', '', 'a'), '')
  })
})

describe('task changes', () => {
  const items: DeliverableItem[] = [
    { id: 'a', title: 'A', status: 'Pending', column: 'todo' },
    { id: 'b', title: 'B', status: 'Pending', column: 'blocked' },
    { id: 'c', title: 'C', status: 'Done' },
  ]
  const ids = (list: DeliverableItem[]) => list.map((i) => i.id).join('')

  it('moves to the end of a column or in front of a card', () => {
    const done = applyTaskChange(items, { type: 'move', id: 'a', column: 'done' })
    assert.equal(ids(done), 'bca')
    assert.equal(done[2].status, 'Done')
    assert.equal(ids(applyTaskChange(items, { type: 'move', id: 'c', column: 'todo', beforeId: 'a' })), 'cab')
  })

  it('edits one task and ignores one that is gone', () => {
    assert.equal(applyTaskChange(items, { type: 'edit', id: 'b', title: 'B2' })[1].title, 'B2')
    assert.equal(applyTaskChange(items, { type: 'edit', id: 'x', title: 'B2' }), items)
  })

  it('closing a task saves only what was edited in it, so an agent\'s rename stays', () => {
    assert.equal(editedText(null), undefined)
    assert.equal(editedText({ from: 'Homepage', text: 'Homepage ' }), undefined)
    assert.equal(editedText({ from: 'Homepage', text: 'Landing page' }), 'Landing page')
    assert.equal(editedText({ from: 'Old text', text: '' }), '')
  })
})
