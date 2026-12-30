// The third round of the remaining cards (batch47-top.js and later).
import test from 'node:test';
import assert from 'node:assert/strict';
import { withCount, boardNeedsProblem, candidates } from '../shared/card-actions.js';
import { HANDLERS } from '../shared/card-handlers/index.js';

let next = 9000;
const mon = (name, more = {}) => ({ id: next, uid: `u${next++}`, name, type: 'Effect Monster', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1000, def: 1000, desc: '', exists: true, ...more });
const board = ({ m = [], s = [], ...more } = {}) => ({ m1: [null, ...Array.from({ length: 5 }, (_, i) => (m[i] ? { card: m[i] } : { card: { exists: false } }))], st: [null, ...Array.from({ length: 6 }, (_, i) => (s[i] ? { card: s[i] } : { card: { exists: false } }))], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...more });

test('Chain Destruction and Chain Disappearance send the monster\'s name to the other player', () => {
  for (const [name, i] of [['Chain Destruction', 1], ['Chain Disappearance', 1]]) {
    const step = withCount(HANDLERS[name].effects[0].steps[i], board(), [{ card: mon('Sangan') }], 1, null, { theirs: board() });
    assert.deepEqual([step.step.pick.filter.names, step.step.pick.nameOfLast], [['Sangan'], undefined]);
    const own = board({ hand: [mon('Sangan'), mon('Other')] });
    const found = candidates({ mine: own, theirs: board(), mainDeck: [mon('Sangan'), mon('Kuriboh')], extraDeck: [], step: step.step });
    assert.deepEqual(found.map((o) => [o.zone, o.card.name]), [['hand', 'Sangan'], ['deck', 'Sangan']]);
  }
});

test('hand sizes and three copies of "7"', () => {
  const needs = (name, i, b, card) => boardNeedsProblem(HANDLERS[name].effects[i], b, board(), card);
  const hand = (n) => board({ hand: Array.from({ length: n }, () => mon('H')) });
  assert.equal(needs('Bottomless Shifting Sand', 1, hand(4)), null);
  assert.ok(needs('Bottomless Shifting Sand', 1, hand(5)));
  assert.deepEqual([!needs('Cyber Archfiend', 0, hand(0)), !needs('Cyber Archfiend', 0, hand(1)), !needs('Cyber Archfiend', 1, hand(0)), !needs('Cyber Archfiend', 1, hand(1))], [true, false, false, true]);
  const seven = () => ({ ...mon('7', { type: 'Spell Card', race: 'Continuous' }), id: 67048711 });
  const sevens = (n) => { const s = Array.from({ length: n }, seven); return needs('7', 0, board({ s }), s[0]); };
  assert.equal(sevens(3), null);
  assert.ok(sevens(2));
});
