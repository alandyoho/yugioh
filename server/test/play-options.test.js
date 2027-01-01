import run from 'node:test';
import assert from 'node:assert/strict';

// The phone app's code isn't next to the server on the Pi: skipped there.
const { playOptions } = await import('../../src/utils/playOptions.js').catch(() => ({}));
const test = (name, body) => run(name, { skip: !playOptions && 'the phone code is not here' }, body);

// What a tapped card's window offers, and the zone the app picks for it.
const board = (m = {}, s = {}) => ({ m1: [0, 1, 2, 3, 4, 5].map((i) => m[i] || { exists: false }), st: [0, 1, 2, 3, 4, 5, 6].map((i) => s[i] || { exists: false }) });
const at = (more) => playOptions({ board: board(), ...more }).map((o) => `${o.label} ${o.zone.join('')}`);
const mon = (type, more = {}) => ({ id: 1, name: 'A', type, ...more });
const on = { ...mon('Effect Monster'), exists: true };
const full = board({ 1: on, 2: on, 3: on, 4: on, 5: on });

test('a monster from each place', () => {
  assert.deepEqual(at({ card: mon('Effect Monster'), from: 'hand' }), ['Normal Summon m13', 'Set m13', 'Special Summon m13']);
  assert.deepEqual(at({ card: mon('Ritual Monster'), from: 'hand' }), ['Ritual Summon m13', 'Special Summon m13']);
  for (const from of ['MainDeckView', 'SendToGraveyard', 'SendToBanishedZone']) assert.deepEqual(at({ card: mon('Normal Monster'), from }), ['Special Summon m13']);
  assert.deepEqual(at({ card: mon('Effect Monster'), from: 'SendToGraveyard', mine: false }), ['Special Summon m13']);
  assert.deepEqual(at({ card: { id: 'token' }, from: 'ExtraDeckView' }), ['Place Token m13']);
});

test('the Extra Deck: one Special Summon, which starts with its materials when you have them', () => {
  const xyz = mon('XYZ Monster', { frameType: 'xyz' });
  assert.deepEqual(at({ card: xyz, from: 'ExtraDeckView' }), ['Special Summon m13']);
  assert.deepEqual(at({ card: xyz, from: 'ExtraDeckView', board: board({ 2: on, 4: on }), materials: [2, 4] }), ['Special Summon m12']);
  assert.deepEqual(at({ card: xyz, from: 'ExtraDeckView', board: full, materials: [1, 2] }), ['Special Summon m11']);
  // Brought back from the graveyard, it has no materials.
  assert.deepEqual(at({ card: xyz, from: 'SendToGraveyard', board: board({ 3: on }) }), ['Special Summon m12']);
  assert.deepEqual(at({ card: mon('Synchro Monster', { frameType: 'synchro' }), from: 'ExtraDeckView', board: full }), ['Special Summon m13']);
  assert.deepEqual(at({ card: mon('Fusion Monster', { frameType: 'fusion' }), from: 'ExtraDeckView' }), ['Special Summon m13']);
});

test('with no free Monster Zone, only a Summon that uses your monsters', () => {
  assert.deepEqual(at({ card: mon('Effect Monster'), from: 'hand', board: full }), []);
  assert.deepEqual(at({ card: mon('Effect Monster'), from: 'hand', board: full, tributes: true }), ['Normal Summon m13', 'Set m13']);
  assert.deepEqual(at({ card: mon('Effect Monster'), from: 'SendToGraveyard', board: full }), []);
});

test('Spells and Traps', () => {
  const spell = mon('Spell Card', { race: 'Normal' }); const trap = mon('Trap Card', { race: 'Normal' });
  assert.deepEqual(at({ card: spell, from: 'hand' }), ['Activate st3', 'Set st3']);
  assert.deepEqual(at({ card: trap, from: 'hand' }), ['Set st3']);
  assert.deepEqual(at({ card: trap, from: 'hand', trapFromHand: true }), ['Activate st3', 'Set st3']);
  assert.deepEqual(at({ card: spell, from: 'MainDeckView' }), ['Place Face-up st3', 'Set st3']);
  for (const from of ['SendToGraveyard', 'SendToBanishedZone']) assert.deepEqual(at({ card: spell, from }), []);
  assert.deepEqual(at({ card: mon('Spell Card', { race: 'Field' }), from: 'hand' }), ['Activate st6', 'Set st6']);
  const s = { ...spell, exists: true };
  assert.deepEqual(at({ card: spell, from: 'hand', board: board({}, { 1: s, 2: s, 3: s, 4: s, 5: s }) }), []);
});
