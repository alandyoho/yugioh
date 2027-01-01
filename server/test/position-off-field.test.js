import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadLibrary } from './support/library.js';
import { applyStep, candidates, parseActions } from '../shared/card-actions.js';

const library = loadLibrary();
const skip = !library.length && 'needs the card library';
const gone = () => ({ exists: false });
const board = (m1 = {}, graveyard = []) => ({ m1: [0, 1, 2, 3, 4, 5].map((i) => m1[i] || gone()), st: Array.from({ length: 7 }, gone), hand: [], graveyard, banishedZone: [], lifePoints: 8000 });
const made = (name, more) => ({ ...library.find((c) => c.name === name), ...more });
const step = (name) => parseActions(made(name)).steps.find((s) => s.do === 'position');

test('a monster destroyed by battle has no battle position to change, and stays in the graveyard', { skip }, () => {
  const sub = made('Submarineroid', { user: 'ann', uid: 's', exists: false }), mine = board({}, [sub]);
  const self = { side: 'mine', zone: 'graveyard', index: 0, card: sub };
  assert.deepEqual(candidates({ mine, theirs: board(), step: step('Submarineroid'), self, source: sub }), []);
  const out = applyStep({ mine, theirs: board(), step: step('Submarineroid'), picks: [{ key: 'self', ...self }], me: 'ann', opponent: 'ben', turn: 3, self });
  assert.deepEqual(out.mine.graveyard, [sub]);
});

test('Kangaroo Champ: the monster it battled changes position only while it is on the field', { skip }, () => {
  const roo = made('Kangaroo Champ', { user: 'ann', uid: 'k', exists: true }), foe = made('Kuriboh', { user: 'ben', uid: 'f' });
  const at = (zone, index) => ({ side: 'mine', zone: 'monsters', index: 2, card: roo, battled: { side: 'theirs', zone, index, id: foe.id, uid: 'f' } });
  const find = (theirs, self) => candidates({ mine: board({ 2: roo }), theirs, step: step('Kangaroo Champ'), self, source: roo }).map((o) => o.card.name);
  assert.deepEqual(find(board({ 3: { ...foe, exists: true } }), at('monsters', 3)), ['Kuriboh']);
  assert.deepEqual(find(board({}, [foe]), at('graveyard', 0)), []);
});

test('an effect that negates a destroyed monster leaves it in the graveyard', { skip }, () => {
  const squirrel = made('Wattsquirrel', { user: 'ann', uid: 'w', exists: true }), foe = made('Kuriboh', { user: 'ben', uid: 'f', exists: false });
  const negate = parseActions(squirrel).steps.find((s) => s.do === 'negate');
  const out = applyStep({ mine: board({ 2: squirrel }), theirs: board({}, [foe]), step: negate, picks: [{ side: 'theirs', zone: 'graveyard', index: 0, card: foe }], me: 'ann', opponent: 'ben', turn: 3, self: { side: 'mine', zone: 'monsters', index: 2, card: squirrel } });
  assert.deepEqual(out.theirs.graveyard, [foe]);
});
