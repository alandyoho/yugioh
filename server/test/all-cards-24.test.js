// Batch 76: Sylvan excavations, Level Warrior, Omega Goggles, and two Traps with conditions on themselves.
import test from 'node:test';
import assert from 'node:assert/strict';

import { findTriggers } from '../shared/triggers.js';
import { findMoments } from '../shared/moments.js';
import { parseActions, candidates, boardNeedsProblem, materialNeedsProblem } from '../shared/card-actions.js';
import { lockProblems } from '../shared/turn-locks.js';
import { fieldRuleProblems } from '../shared/field-rules.js';
import { applyTopRules } from '../shared/top-rules.js';

let id = 23950;
const card = (name, more = {}) => ({ id: ++id, uid: `f${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const trap = (name, more = {}) => card(name, { type: 'Trap Card', frameType: 'trap', race: 'Normal', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const effectsOf = (c) => parseActions(c).effects;
const GONE = { exists: false };

test('Sylvan Snapdrassinagon: from the hand or the field, not from the Deck', () => {
  const s = card('Sylvan Snapdrassinagon', { race: 'Plant' }), lost = { ...s, ...GONE };
  const fires = (from) => findTriggers(room(from, board()), room(board({ graveyard: [lost] }), board()), { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === s.name).length;
  assert.deepEqual([fires(board({ m: [s] })), fires(board({ hand: [lost] })), fires(board())], [1, 1, 0]);
});
test('Mount Sylvania: a Plant from the hand, or a face-up one from the field', () => {
  const plant = (n, more) => card(n, { race: 'Plant', ...more }), e = effectsOf(card('Mount Sylvania', { type: 'Spell Card', race: 'Field' }))[0];
  const mine = board({ m: [plant('Up'), plant('Down', { set: true })], hand: [plant('Held', GONE), card('Elf', GONE)] });
  assert.deepEqual(candidates({ mine, theirs: board(), step: e.steps[0] }).map((o) => o.card.name).sort(), ['Held', 'Up']);
});
test('Level Warrior: Level 2 alone on the field, Level 4 from the hand', () => {
  const w = card('Level Warrior', { level: 3 }), [normal, special] = effectsOf(w);
  const ok = (e, mine, theirs) => !boardNeedsProblem(e, mine, theirs, w);
  assert.deepEqual([ok(normal, board({ m: [w] }), board()), ok(normal, board({ m: [w] }), board({ m: [card('Foe')] }))], [true, false]);
  assert.deepEqual([ok(special, board(), board({ m: [card('Foe')] })), ok(special, board({ m: [card('Ally')] }), board({ m: [card('Foe')] }))], [true, false]);
});
test("Tyrant's Tummyache and Sanguine Swamp destroy themselves", () => {
  const left = (s, more = {}) => { const r = room(board({ s, ...more }), board()); return applyTopRules(r, r).hostBoard.st.map((z) => (z && z.card ? z.card : z)).filter((c) => c && c.exists).map((c) => c.name); };
  const t = trap("Tyrant's Tummyache", { desc: 'If you have 3 or more cards in your hand, destroy this card.' }), w = trap('Sanguine Swamp', { desc: 'If you control any other Spell or Trap Cards, destroy this card.' });
  const held = (n) => ({ hand: Array.from({ length: n }, (_, i) => card(`H${i}`, GONE)) });
  assert.deepEqual([left([t], held(2)), left([t], held(3))], [[t.name], []]);
  assert.deepEqual([left([w]), left([w, trap('Set one', { set: true })])], [[w.name], ['Set one']]);
});
test('Sanguine Swamp: nobody activates a face-down Spell or Trap', () => {
  const r = room(board({ s: [trap('Sanguine Swamp', { desc: 'Face-down Spell and Trap Cards cannot be activated.' })] }), board());
  const stopped = (c) => { const a = { kind: 'activate', card: c }; return [...lockProblems(r, 'kaiba', a), ...fieldRuleProblems(r, 'kaiba', a)].length > 0; };
  assert.deepEqual([stopped(trap('Down', { set: true })), stopped(trap('Up')), stopped(trap('Held', GONE))], [true, false, false]);
});
test('Slushy: 3 copies between the graveyard and the banished cards', () => {
  const copies = [1, 2, 3].map(() => card('Slushy', GONE)), e = effectsOf(copies[0]).find((x) => x.from.includes('graveyard'));
  const ok = (graveyard, banishedZone) => !boardNeedsProblem(e, board({ graveyard, banishedZone }), board(), copies[0]);
  assert.deepEqual([ok(copies.slice(0, 1), copies.slice(1)), ok(copies, []), ok(copies.slice(0, 2), [])], [true, true, false]);
});
test('Battleship Cherry Blossom: the damage needs Dianthus as a material', () => {
  const e = effectsOf(card('CXyz Battleship Cherry Blossom')).find((x) => x.materialNeeds);
  assert.equal(materialNeedsProblem(e, { xyzMaterials: [card('Battlecruiser Dianthus')] }), null);
  assert.ok(materialNeedsProblem(e, { xyzMaterials: [card('Elf')] }));
});
test('Worm Jetelikpse: back only the turn it was flipped', () => {
  const back = (flippedTurn) => { const w = card('Worm Jetelikpse', flippedTurn ? { flippedTurn } : {}); return findMoments(room(board({ m: [w] }), board()), room(board({ graveyard: [{ ...w, ...GONE, destroyedTurn: 3 }] }), board()), { me: 'yugi', board: 'hostBoard' }).length; };
  assert.deepEqual([back(3), back(1), back(null)], [1, 0, 0]);
});
