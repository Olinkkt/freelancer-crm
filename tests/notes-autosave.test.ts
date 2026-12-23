import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { POST } from '@/app/api/notes/route'
import { db } from '@/lib/db/client'
import { ensureDbInitialized } from '@/lib/db/init'
import * as repo from '@/lib/db/repository'
import { createNotesAutosave, type AutosaveState } from '@/lib/notes-autosave'

describe('notes autosave', () => {
  /** An editor whose saves are answered by hand */
  function editor(stored = 'Brief') {
    const calls: { notes: string; base: string; answer: (saved: string | null) => void }[] = []
    const shown = { text: stored, state: 'idle' as AutosaveState }
    const autosave = createNotesAutosave({
      stored,
      delayMs: 5,
      save: (notes, base) => new Promise((answer) => calls.push({ notes, base, answer })),
      onChange: (text, state) => Object.assign(shown, { text, state }),
    })
    return { autosave, calls, shown }
  }
  const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms))

  it('knows what a closing page still has to send, until the server has answered', async () => {
    const { autosave, calls, shown } = editor()
    assert.equal(autosave.unsaved(), null)
    autosave.edit('Brief!')
    assert.deepEqual(autosave.unsaved(), { notes: 'Brief!', base: 'Brief' })
    await tick(30)
    assert.equal(calls.length, 1)
    assert.deepEqual(autosave.unsaved(), { notes: 'Brief!', base: 'Brief' }, 'sent, but not confirmed')
    calls[0].answer('Brief!')
    await tick()
    assert.equal(autosave.unsaved(), null)
    assert.equal(shown.state, 'saved')
  })

  it('keeps text typed during a save and sends it next, one save at a time', async () => {
    const { autosave, calls, shown } = editor()
    autosave.edit('a')
    void autosave.flush()
    await tick()
    autosave.edit('ab')
    void autosave.flush()
    await tick()
    assert.equal(calls.length, 1)
    calls[0].answer('a\n\nagent')
    await tick()
    assert.equal(shown.text, 'ab', 'typing is never replaced')
    assert.deepEqual([calls[1].notes, calls[1].base], ['ab', 'a'])
    calls[1].answer('ab\n\nagent')
    await tick()
    assert.equal(shown.text, 'ab\n\nagent')
  })

  it('keeps the text after a failed save', async () => {
    const { autosave, calls } = editor()
    autosave.edit('x')
    void autosave.flush()
    await tick()
    calls[0].answer(null)
    await tick()
    assert.ok(autosave.hasFailed())
    assert.deepEqual(autosave.unsaved(), { notes: 'x', base: 'Brief' })
  })

  it('shows notes changed elsewhere, but not over unsaved typing', () => {
    const { autosave, shown } = editor()
    autosave.sync('From the agent')
    assert.equal(shown.text, 'From the agent')
    autosave.edit('Mine')
    autosave.sync('Agent again')
    assert.equal(shown.text, 'Mine')
    void autosave.flush()
  })
})

describe('POST /api/notes, sent while the page closes', () => {
  before(() => {
    delete process.env.AUTH_SECRET
    return ensureDbInitialized()
  })
  after(async () => {
    delete process.env.AUTH_SECRET
    await db.deleteFrom('deals').execute()
    await db.deleteFrom('contacts').execute()
  })

  const send = (body: unknown, headers: Record<string, string> = {}) =>
    POST(
      new Request('http://localhost:3000/api/notes', {
        method: 'POST',
        headers: { host: 'localhost:3000', 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(body),
      })
    )

  it('stores the notes, merges, and may arrive twice', async () => {
    const deal = await repo.createDeal({
      title: 'Site', contactName: 'Jana', value: '', rawAmount: 1, stage: 'Lead', next: 'Call', color: 'blue', notes: 'Brief',
    })
    await repo.updateDeal({ id: deal.id, notes: 'Brief\n\nAgent' })
    const body = { dealId: deal.id, notes: 'Brief, typed', base: 'Brief' }
    assert.equal((await send(body)).status, 204)
    assert.equal((await send(body)).status, 204)
    assert.equal((await repo.getDealById(deal.id))?.notes, 'Brief, typed\n\nAgent')
  })

  it('refuses other websites, a locked workspace, bad input and unknown deals', async () => {
    const body = { dealId: 'gone', notes: 'x', base: '' }
    assert.equal((await send(body)).status, 404)
    assert.equal((await send({ dealId: 'gone' })).status, 400)
    assert.equal((await send(body, { origin: 'https://evil.example' })).status, 401)
    process.env.AUTH_SECRET = 'notes-route-test-secret'
    assert.equal((await send(body)).status, 401)
  })
})
