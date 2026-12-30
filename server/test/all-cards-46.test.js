// Round 46: numbers declared before a toss, Equip Spells counted, and rules after a battle.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, withCount, applyStep } from '../shared/card-actions.js';
import { handMaterials, otherMaterialProblems } from '../shared/restrictions.js';
import { applyTopRules } from '../shared/top-rules.js';

let id = 45950;
const card = (name, more = {}) => ({ id: ++id, uid: `f${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const trap = (name, more = {}) => card(name, { type: 'Trap Card', frameType: 'trap', race: 'Normal', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const GONE = { exists: false };
const effectsOf = (name) => parseActions(card(name)).effects;
const spellCard = (name, more = {}) => card(name, { type: 'Spell Card', frameType: 'spell', race: 'Normal', ...more });

const run = (step, mine, theirs, picks, more = {}) => applyStep({ mine, theirs, step, picks, me: 'yugi', opponent: 'kaiba', turn: 3, ...more });
const slotOf = (r, i, b = 'hostBoard') => { const c = r[b].m1[i]; return c && c.card ? c.card : c; };

const lpBoth = (r) => { r.hostBoard.lifePoints ??= 8000; r.guestBoard.lifePoints ??= 8000; return r; };
const self = (c, zone = 'monsters') => ({ side: 'mine', zone, index: 1, card: c });
const count = (step, mine, picks = [], moved = 0, theirs = board(), me = null) => withCount(step, mine, picks, moved, null, { theirs, self: me, turn: 3 });

const last = (...cards) => cards.map((c, i) => ({ side: 'mine', zone: 'monsters', index: i + 1, card: c }));

const equip = (host, more = {}) => spellCard('Axe of Despair', { race: 'Equip', equippedTo: { board: 'hostBoard', index: 1, id: host.id, uid: host.uid }, ...more });

test('Sixth Sense: the roll is how many cards are drawn or sent', () => {
  const [, , draw, mill] = effectsOf('Sixth Sense')[0].steps;
  assert.deepEqual([withCount(draw, board(), [], 5, [5, 6]).n, withCount(mill, board(), [], 3, [5, 6]).n, draw.saidRoll, mill.saidRoll], [5, 3, true, false]);
});

test('BIG Win!?: the declared Level, or 500 LP for each Level', () => {
  const [, , level, lose] = effectsOf('BIG Win!?')[0].steps, mine = board({ m: [card('A')] });
  assert.deepEqual([withCount(level, mine, [], 2, [7]).set, withCount(lose, mine, [], 0, [7]).amount], [7, -3500]);
});

test('Level Conversion Lab: a monster in the hand takes the rolled Level', () => {
  const m = card('A', { exists: false, level: 7 }), mine = board({ hand: [m] });
  const step = withCount(effectsOf('Level Conversion Lab')[0].steps[3], mine, [{ side: 'mine', zone: 'hand', index: 0, card: m }], 4);
  assert.equal(run(step, mine, board(), [{ side: 'mine', zone: 'hand', index: 0, card: m }]).mine.hand[0].levelNow, 4);
});

test('Eccentric Boy: exactly 1 other material, any non-Tuner monster in the hand', () => {
  const boy = card('Eccentric Boy'), a = card('A');
  assert.deepEqual(handMaterials([boy], card('S'), [a, trap('T')]).map((o) => o.index), [0]);
  const bad = (...rest) => otherMaterialProblems([boy, ...rest], (c) => c.level).length > 0;
  assert.deepEqual([bad({ ...a, fromHand: true }), bad(a), bad({ ...a, fromHand: true }, card('B'))], [false, true, true]);
});

test('Morale Boost: 1000 LP for an Equip Spell equipped, 1000 damage when it leaves', () => {
  const host = card('Host'), boost = spellCard('Morale Boost'), e = equip(host);
  const off = room(board({ m: [host], s: [boost] }), board()), on = room(board({ m: [host], s: [boost, e] }), board());
  assert.equal(applyTopRules(off, on, 'yugi').hostBoard.lifePoints, 9000);
  assert.equal(applyTopRules(on, { ...off, hostBoard: { ...off.hostBoard, graveyard: [{ ...e, exists: false }] } }, 'yugi').hostBoard.lifePoints, 7000);
});

test('Core Reinforcement: its monster destroyed in its controller\'s End Phase deals its ATK', () => {
  const m = card("Koa'ki Meiru Guardian", { atk: 1900 }), core = trap('Core Reinforcement', { equippedTo: { board: 'hostBoard', index: 1, id: m.id, uid: m.uid, bond: true } });
  const go = (phase) => { const duel = { phase, turnPlayer: 'yugi' }; return applyTopRules(room(board({ m: [m], s: [core] }), board(), duel), room(board({ graveyard: [{ ...m, exists: false }, { ...core, exists: false }] }), board(), duel), 'yugi').hostBoard.lifePoints; };
  assert.deepEqual([go('end'), go('main1')], [6100, 8000]);
});
