// Batch 73: cards that were partly done.
import test from 'node:test';
import assert from 'node:assert/strict';

import { findMoments } from '../shared/moments.js';
import { withCount, parseActions, candidates, boardNeedsProblem } from '../shared/card-actions.js';

let id = 20950;
const card = (name, more = {}) => ({ id: ++id, uid: `f${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const foe = (more) => card('Foe', { user: 'kaiba', ...more });
const trap = (name, more = {}) => card(name, { type: 'Trap Card', frameType: 'trap', race: 'Normal', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const steps = (c) => parseActions(c).effects[0].steps;
const effectsOf = (c) => parseActions(c).effects;

test("Wolf in Sheep's Clothing: battle damage from a direct attack, then the same name from the Deck", () => {
  const t = trap("Wolf in Sheep's Clothing"), a = foe();
  const f = (duel, lifePoints) => room(board({ s: [t], lifePoints }), board({ m: [a] }), { phase: 'battle', turnPlayer: 'kaiba', ...duel });
  const before = f({ pendingAttack: { by: 'kaiba', attackerId: a.id, attackerUid: a.uid, attackerIndex: 1, targetId: null, targetIndex: null, status: 'declared' } }, 8000);
  const hits = (lp) => findMoments(before, f({ pendingAttack: null }, lp), { me: 'yugi', board: 'hostBoard' }).filter((x) => x.card.name === t.name).length;
  assert.deepEqual([hits(6500), hits(8000)], [1, 0]);
  const kuriboh = card('Kuriboh', { level: 1, exists: false });
  const step = withCount(effectsOf(t)[0].steps[2], board(), [{ card: kuriboh, side: 'mine', zone: 'monsters', index: 0 }], 1, null, { theirs: board() });
  assert.deepEqual(candidates({ mine: board(), theirs: board(), mainDeck: [card('Sangan', { exists: false }), card('Kuriboh', { level: 1, exists: false })], step }).map((o) => o.card.name), ['Kuriboh']);
});
test('Alector: 2 face-up monsters of the same Attribute, not just any 2', () => {
  const c = card('Alector, Sovereign of Birds'), e = effectsOf(c).find((x) => x.from.includes('hand'));
  const go = (...at) => boardNeedsProblem(e, board(), board({ m: at.map((attribute) => foe({ attribute })) }), c);
  assert.equal(go('DARK', 'LIGHT', 'DARK'), null);
  assert.ok(go('DARK', 'LIGHT'));
});
test('Worm Yagan and Totem Dragon check the field and the Graveyard', () => {
  const w = card('Worm Yagan', gone), we = effectsOf(w).find((x) => x.from.includes('graveyard')), xex = card('Worm Xex');
  assert.equal(boardNeedsProblem(we, board({ m: [xex], graveyard: [w] }), board(), w), null);
  assert.ok(boardNeedsProblem(we, board({ m: [xex, card('Other')], graveyard: [w] }), board(), w));
  assert.ok(boardNeedsProblem(we, board({ m: [card('Other')], graveyard: [w] }), board(), w));
  const t = card('Totem Dragon', { ...gone, race: 'Dragon' }), te = effectsOf(t).find((x) => x.from.includes('graveyard'));
  assert.equal(boardNeedsProblem(te, board({ graveyard: [t] }), board(), t), null);
  assert.ok(boardNeedsProblem(te, board({ graveyard: [t, card('Elf', { ...gone, race: 'Spellcaster' })] }), board(), t));
});
test('Constellar Kaus: both choices share the same two uses', () => {
  assert.deepEqual(effectsOf(card('Constellar Kaus')).map((e) => e.limit), [{ per: 'turn', index: 0, times: 2 }, { per: 'turn', index: 0, times: 2 }]);
});
