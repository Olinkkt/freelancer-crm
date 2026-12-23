import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { VIEWS, parseHash, toHash } from '../lib/view-route'

describe('view routes', () => {
  it('round-trips every view and a deal', () => {
    for (const view of VIEWS) {
      assert.deepEqual(parseHash(toHash({ view, dealId: null })), { view, dealId: null })
    }
    const deal = { view: 'Deal' as const, dealId: 'deal-1/a b' }
    assert.deepEqual(parseHash(toHash(deal)), deal)
  })

  it('keeps Home at the bare URL and falls back to it', () => {
    assert.equal(toHash({ view: 'Home', dealId: null }), '')
    assert.deepEqual(parseHash('#/nope'), { view: 'Home', dealId: null })
    assert.deepEqual(parseHash('#/deals/%'), { view: 'Deal', dealId: null })
  })
})
