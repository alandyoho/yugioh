// Round 45: Synchro Materials from the hand, two declarations at once, and Traps held back at a Summon.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, withCount, matchesFilter } from '../shared/card-actions.js';
import { handMaterials, otherMaterialProblems } from '../shared/restrictions.js';
import { findSummonResponses } from '../shared/summon-responses.js';

let id = 44950;
const card = (name, more = {}) => ({ id: ++id, uid: `f${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const trap = (name, more = {}) => card(name, { type: 'Trap Card', frameType: 'trap', race: 'Normal', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const GONE = { exists: false };
const effectsOf = (name) => parseActions(card(name)).effects;
const spellCard = (name, more = {}) => card(name, { type: 'Spell Card', frameType: 'spell', race: 'Normal', ...more });

const slotOf = (r, i, b = 'hostBoard') => { const c = r[b].m1[i]; return c && c.card ? c.card : c; };

const lpBoth = (r) => { r.hostBoard.lifePoints ??= 8000; r.guestBoard.lifePoints ??= 8000; return r; };
const self = (c, zone = 'monsters') => ({ side: 'mine', zone, index: 1, card: c });
const count = (step, mine, picks = [], moved = 0, theirs = board(), me = null) => withCount(step, mine, picks, moved, null, { theirs, self: me, turn: 3 });

const last = (...cards) => cards.map((c, i) => ({ side: 'mine', zone: 'monsters', index: i + 1, card: c }));

const inHand = (c) => ({ ...c, fromHand: true });
const lv = (c) => c.level;

test('Mara of the Nordic Alfar: exactly 2 "Nordic" monsters, both from the hand', () => {
  const mara = card('Mara of the Nordic Alfar'), a = card('Tanngnjostr of the Nordic Beasts'), b = card('Guldfaxe of the Nordic Beasts'), other = card('Celtic Guardian');
  assert.deepEqual(handMaterials([mara], card('Odin'), [a, other, b]).map((o) => o.index), [0, 2]);
  const bad = (...rest) => otherMaterialProblems([mara, ...rest], lv).length > 0;
  assert.deepEqual([bad(inHand(a), inHand(b)), bad(inHand(a)), bad(a, inHand(b)), bad(inHand(a), inHand(other))], [false, true, true, true]);
});

test('Malefic Parallel Gear takes 1 "Malefic" monster from the hand; Blue Impala from the hand or field', () => {
  const gear = card('Malefic Parallel Gear'), m = card('Malefic Stardust Dragon'), impala = card('Mecha Phantom Beast Blue Impala'), h = card('Mecha Phantom Beast Hamstrat');
  const bad = (...list) => otherMaterialProblems(list, lv).length > 0;
  assert.deepEqual([bad(gear, inHand(m)), bad(gear, m), bad(impala, h), bad(impala, inHand(h)), bad(impala, card('Other'))], [false, true, false, false, true]);
});

test('T.G. Cyber Magician: hand materials only for a "T.G." Synchro Monster, and any others may still be used', () => {
  const t = card('T.G. Cyber Magician'), w = card('T.G. Warwolf');
  assert.deepEqual([handMaterials([t], card('T.G. Hyper Librarian'), [w]).length, handMaterials([t], card('Stardust Dragon'), [w]).length], [1, 0]);
  assert.deepEqual(otherMaterialProblems([t, card('Celtic Guardian')], lv), []);
});

test('A Synchro Monster is never offered materials from the hand by an ordinary Tuner', () => {
  assert.deepEqual(handMaterials([card('Junk Synchron')], card('Junk Warrior'), [card('T.G. Warwolf')]), []);
});

test('Gishki Psychelone: both the Type and the Attribute have to be right', () => {
  const step = effectsOf('Gishki Psychelone')[0].steps[3], said = { race: 'Dragon', attribute: 'LIGHT' };
  const f = withCount({ ...step, pick: { ...step.pick, amongLast: undefined } }, board(), [], 1, said, { theirs: board(), turn: 3 }).pick.filter;
  assert.deepEqual([['Dragon', 'LIGHT'], ['Dragon', 'DARK'], ['Fiend', 'LIGHT']].map(([race, attribute]) => matchesFilter(card('x', { race, attribute }), f)), [true, false, false]);
});

test('Abyssal Designator: the other player gets the declared Type and Attribute', () => {
  const step = effectsOf('Abyssal Designator')[0].steps.at(-1);
  const f = withCount(step, board(), [], 0, { race: 'Fiend', attribute: 'DARK' }, { theirs: board(), turn: 3 }).step.pick.filter;
  assert.deepEqual([f.race, f.attribute], ['Fiend', 'DARK']);
});

test('Spell Economics: your Spells cost no Life Points, your Traps still do', () => {
  const lp = { do: 'lp', who: 'me', amount: -1000, cost: true }, eco = spellCard('Spell Economics'), mine = board({ s: [eco] });
  const pay = (c, b = mine) => withCount(lp, b, [], 0, null, { theirs: board(), self: self(c, 'spelltraps'), turn: 3 }).amount;
  assert.deepEqual([pay(spellCard('A')), pay(trap('B')), pay(spellCard('A'), board())], [0, -1000, -1000]);
});

test('Goblin Pothole Squad: "Trap Hole" Traps can\'t answer a Summon, except Dark Trap Hole', () => {
  const s = card('Summoned', { atk: 2000 }), hole = trap('Trap Hole', { set: true, setTurn: 1 });
  const offers = (more) => findSummonResponses({ board: board({ s: [hole] }), duel: { turn: 3 }, pending: { board: 'hostBoard', by: 'yugi', turn: 3, summons: [{ board: 'hostBoard', by: 'yugi', index: 1, id: s.id, uid: s.uid, name: s.name, how: 'normal', atk: 2000 }] }, room: room(board({ m: [s] }), board({ m: more, s: [hole] })) }).length;
  assert.deepEqual([offers([]), offers([card('Goblin Pothole Squad')])], [1, 0]);
});
