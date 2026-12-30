// Batch 77: counts taken when an effect resolves, and Number C65's lock.
import test from 'node:test';
import assert from 'node:assert/strict';

import { parseActions, candidates, withCount, boardNeedsProblem } from '../shared/card-actions.js';
import { applyEndPhaseRule } from '../src/rules.js';
import { lockProblems } from '../shared/turn-locks.js';

let id = 24950;
const card = (name, more = {}) => ({ id: ++id, uid: `f${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const trap = (name, more = {}) => card(name, { type: 'Trap Card', frameType: 'trap', race: 'Normal', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const effectsOf = (c) => parseActions(c).effects;
const GONE = { exists: false };

test('Vylon Soldier: as many as the Equip Cards on it', () => {
  const v = card('Vylon Soldier'), step = effectsOf(v)[0].steps[0], other = card('Other');
  const equip = (to) => card('E', { type: 'Spell Card', race: 'Equip', equippedTo: { board: 'hostBoard', index: 1, id: to.id, uid: to.uid } });
  const n = (s) => withCount(step, board({ m: [v, other], s }), [], 0, null, { theirs: board(), self: { card: v, side: 'mine', zone: 'monsters', index: 1 } }).pick.n;
  assert.deepEqual([n([]), n([equip(v), equip(v), equip(other)])], [0, 2]);
  const foes = board({ m: [card('Foe')] }), mine = board({ m: [v] });
  assert.deepEqual(candidates({ mine, theirs: foes, step: withCount(step, mine, [], 0, null, { theirs: foes, self: { card: v, side: 'mine', zone: 'monsters', index: 1 } }) }), []);
});
test('Symbol of Heritage: only a monster with 3 copies in the graveyard', () => {
  const g = (name, n) => Array.from({ length: n }, () => card(name, GONE)), step = effectsOf(card('Symbol of Heritage', { type: 'Spell Card', race: 'Equip' })).find((e) => e.steps.length === 2).steps[0];
  const names = (graveyard) => { const mine = board({ graveyard }); return [...new Set(candidates({ mine, theirs: board(), step: withCount(step, mine, [], 0, null, { theirs: board() }) }).map((o) => o.card.name))]; };
  assert.deepEqual([names([...g('A', 3), ...g('B', 2)]), names(g('B', 2))], [['A'], []]);
});
test('Mist Valley Windmaster: each hand down to 4', () => {
  const e = effectsOf(card('Mist Valley Windmaster'))[0], hand = (n) => ({ hand: Array.from({ length: n }, (_, i) => card(`H${i}`, GONE)) });
  assert.deepEqual(e.steps.map((s) => withCount(s, board(hand(6)), [], 0, null, { theirs: board(hand(5)) }).pick.n), [2, 1]);
});
test("Number C65: its controller's opponent's Effect Monsters, with Number 65 as a material", () => {
  const stopped = (xyzMaterials, user = 'kaiba') => lockProblems(room(board({ m: [card('Number C65: King Overfiend', { xyzMaterials })] }), board()), user, { kind: 'activate', card: card('Foe'), effect: { steps: [] }, zone: 'monsters' }).length > 0;
  assert.deepEqual([stopped([card('Number 65: Djinn Buster')]), stopped([card('Elf')]), stopped([card('Number 65: Djinn Buster')], 'yugi')], [true, false, false]);
});
test('The Immortal Bushi: no monsters, and only Warriors in the graveyard', () => {
  const e = effectsOf(card('The Immortal Bushi')).find((x) => x.boardNeeds), warrior = card('W', { ...GONE, race: 'Warrior' }), fiend = card('F', { ...GONE, race: 'Fiend' });
  const ok = (b) => !boardNeedsProblem(e, board(b), board(), card('The Immortal Bushi'));
  assert.deepEqual([ok({ graveyard: [warrior] }), ok({ graveyard: [warrior, fiend] }), ok({ graveyard: [warrior], m: [card('On the field')] })], [true, false, false]);
});
test('Elemental HERO Chaos Neos: each number of heads has its own result', () => {
  const e = effectsOf(card('Elemental HERO Chaos Neos')).filter((x) => x.steps.some((s) => s.do === 'coin'));
  assert.deepEqual([e.length, e[0].steps.map((s) => s.ifRoll && s.ifRoll[0])], [1, [undefined, 3, 2, 1]]);
});
test('Elemental HERO Chaos Neos: goes back at the End Phase and Sets the other face-up monsters', () => {
  const run = (neos) => { const mine = board({ m: [card('Elemental HERO Chaos Neos', { type: 'Fusion Monster', frameType: 'fusion', desc: 'Once per turn, during the End Phase: Shuffle this card into the Extra Deck, and if you do, Set all face-up monsters on the field.', ...neos }), card('Ally')] }), theirs = board({ m: [card('Foe', { user: 'kaiba' }), card('T', { type: 'Token', user: 'kaiba' })] });
    const before = room(mine, theirs); before.duel = { ...before.duel, phase: 'main2' };
    const out = applyEndPhaseRule(before, { ...before, duel: { ...before.duel, phase: 'end' } }), c = (b, i) => out[b].m1[i].card || out[b].m1[i];
    return [c('hostBoard', 1).exists, c('hostBoard', 2).set, c('guestBoard', 1).set, c('guestBoard', 2).set]; };
  assert.deepEqual([run({}), run({ negated: true })], [[false, true, true, false], [true, false, false, false]]);
});
