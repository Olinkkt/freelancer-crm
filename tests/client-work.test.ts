import test from 'node:test'
import assert from 'node:assert/strict'
import { currentWork } from '../lib/client-work'
import type { Deal } from '../lib/crm-types'

const deal = (id: string, stage: Deal['stage'], contactId = 'c1') => ({ id, stage, contactId }) as Deal

test('currentWork lists a client’s unfinished deals, projects first', () => {
  const deals = [deal('lead', 'Lead'), deal('done', 'Completed'), deal('build', 'Build'), deal('other', 'Build', 'c2')]
  assert.deepEqual(currentWork(deals, 'c1').map((d) => d.id), ['build', 'lead'])
})
