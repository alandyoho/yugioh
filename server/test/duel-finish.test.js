import { test as run } from 'node:test';
import assert from 'node:assert/strict';

// The app's files aren't next to the server's on the Pi: these tests are skipped there.
const missing = (e) => { if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e; return {}; };
const { legalZones } = await import('../../src/utils/legalZones.js').catch(missing);
const { chainRows } = await import('../../src/utils/chainRows.js').catch(missing);
const test = (name, body) => run(name, { skip: !legalZones || !chainRows }, body);

const empty = (blocked) => ({ card: { exists: false, ...(blocked ? { blocked } : {}) } });
const row = (n, filled = {}) => Object.fromEntries(Array.from({ length: n }, (_, i) => [i + 1, filled[i + 1] || empty()]));
const mon = (x = {}) => ({ id: 1, name: 'M', type: 'Effect Monster', exists: true, ...x });
const board = ({ m1, st } = {}) => ({ m1: row(5, m1), st: row(6, st) });
const all = (z) => [1, 2, 3, 4, 5].map((i) => z + i);

test('a monster from the hand lights the free Monster Zones only', () => {
  const b = board({ m1: { 2: mon(), 4: empty('Ojama King') } });
  assert.deepEqual(legalZones({ card: mon(), from: 'hand', board: b }), ['m11', 'm13', 'm15']);
});

test('Spells and Traps from the hand light free Spell & Trap Zones, and a Field Spell the Field Zone', () => {
  const b = board({ st: { 1: { exists: true }, 6: { exists: true } } });
  assert.deepEqual(legalZones({ card: { type: 'Trap Card', race: 'Normal' }, from: 'hand', board: b }), ['st2', 'st3', 'st4', 'st5']);
  assert.deepEqual(legalZones({ card: { type: 'Spell Card', race: 'Field' }, from: 'hand', board: b }), ['st6']);
});

test('an Xyz Monster from the Extra Deck also lights your face-up monsters', () => {
  const b = board({ m1: { 1: mon(), 2: mon({ set: true }) } });
  const zones = legalZones({ card: { type: 'XYZ Monster', frameType: 'xyz' }, from: 'ExtraDeckView', board: b });
  assert.ok(zones.includes('m11') && !zones.includes('m12') && zones.includes('m13'));
  assert.ok(zones.includes('graveyard0') && !zones.includes('extraDeck0') && !zones.includes('mainDeck0'));
});

test("a card from the field can go to a free zone in its row or your piles; the opponent's card can't go to your piles", () => {
  const b = board({ m1: { 1: mon() } });
  assert.deepEqual(legalZones({ card: mon(), from: 'field', at: ['m1', 1], board: b }), [...all('m1').slice(1), 'graveyard0', 'banishedZone0', 'mainDeck0']);
  assert.deepEqual(legalZones({ card: mon(), from: 'field', at: ['m1', 1], board: b, mine: false }), all('m1').slice(1));
});

test('no board or no card lights nothing', () => {
  assert.deepEqual(legalZones({ card: mon(), from: 'hand', board: null }), []);
  assert.deepEqual(legalZones({ card: null, from: 'hand', board: board() }), []);
});

test('the Chain line lists the links in order, with what has happened to each', () => {
  const pending = { at: 3, name: 'Solemn Judgment', by: 'ann', chain: [{ at: 1, name: 'Dark Hole', by: 'ann' }, { at: 2, name: 'Magic Jammer', by: 'bob' }], resolved: [3], negatedLinks: [2], resolving: 1 };
  assert.deepEqual(chainRows(pending, 'ann').map((r) => [r.number, r.name, r.by, r.status]), [
    [1, 'Dark Hole', 'You', 'resolving'], [2, 'Magic Jammer', 'bob', 'negated'], [3, 'Solemn Judgment', 'You', 'done']]);
  assert.deepEqual(chainRows({ at: 1, name: 'Dark Hole', by: 'ann' }, 'ann'), []);
});
