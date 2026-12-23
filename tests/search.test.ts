import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { buildPaletteItems, searchPalette } from '../components/command-palette/palette-items'
import { toggleTaskLine } from '../components/notes/markdown'
import type { Contact, Deal } from '../lib/crm-types'
import { matchesSearch } from '../lib/search'

const noop = () => {}
const commands = {
  navigate: noop,
  newDeal: noop,
  newClient: noop,
  showShortcuts: noop,
  openDeal: noop,
  openClient: noop,
  openNotes: noop,
}
const deals: Deal[] = [
  { id: 'd1', title: 'Pekařství web', contactName: 'Jana Nováková', value: '1', rawAmount: 1, stage: 'Lead', next: 'Call', color: 'blue' },
]
const clients: Contact[] = [
  { id: 'c1', name: 'Jana Nováková', email: 'jana@example.com', deals: 1, lastTouch: 'Today', color: 'blue' },
]
const items = buildPaletteItems(deals, clients, commands)
const ids = (query: string) => searchPalette(items, query, null).map((i) => i.id)

describe('search', () => {
  it('ignores case and accents', () => {
    assert.ok(matchesSearch('novak', ['Jana Nováková']))
    assert.ok(matchesSearch('PEKAŘ', ['pekarstvi']))
    assert.ok(matchesSearch('  ', ['anything']))
    assert.ok(!matchesSearch('petr', ['Jana', undefined]))
  })

  it('the palette puts the best match first', () => {
    assert.equal(ids('pekarstvi')[0], 'deal-d1')
    assert.equal(ids('jana')[0], 'client-c1')
    assert.equal(ids('settings')[0], 'go-Settings')
  })

  it('a prefix limits the palette to one category', () => {
    assert.deepEqual(ids('#'), ['deal-d1'])
    assert.deepEqual(ids('@jana'), ['client-c1'])
    assert.deepEqual(ids('>new'), ['new-deal', 'new-client'])
  })
})

describe('markdown task list', () => {
  it('ticks and unticks the given line only', () => {
    const source = '# Brief\n- [ ] logo\n- [x] copy'
    assert.equal(toggleTaskLine(source, 2), '# Brief\n- [x] logo\n- [x] copy')
    assert.equal(toggleTaskLine(source, 3), '# Brief\n- [ ] logo\n- [ ] copy')
    assert.equal(toggleTaskLine(source, 9), source)
  })
})
