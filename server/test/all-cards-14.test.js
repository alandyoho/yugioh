// Batch 66 and the shared rules with it.
import test from 'node:test';
import assert from 'node:assert/strict';

import { applySpecial } from '../src/special-effects.js';
import { findActivationResponses, cannotBeNegated, sealedBy } from '../shared/activation-responses.js';
import { isUnaffected } from '../shared/restrictions.js';
import { applyLocks } from '../shared/lockdown.js';
import { substituteFor } from '../shared/substitutes.js';
import { currentStats } from '../shared/stats.js';
import { drawChoices } from '../shared/normal-draw.js';
import { boardNeedsProblem, parseActions } from '../shared/card-actions.js';
import { findTriggers } from '../shared/triggers.js';

let id = 14950;
const card = (name, more = {}) => ({ id: ++id, uid: `f${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const foe = (more) => card('Foe', { user: 'kaiba', ...more });
const spell = (name, race = 'Continuous', more = {}) => card(name, { type: 'Spell Card', frameType: 'spell', race, ...more });
const trap = (name, more = {}) => card(name, { type: 'Trap Card', frameType: 'trap', race: 'Normal', ...more });
const on = (m, index = 1, side = 'hostBoard') => ({ equippedTo: { id: m.id, uid: m.uid, index, board: side } });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const at = (b, i, row = 'm1') => { const s = b[row][i]; return s.card || s; };
// eslint-disable-next-line no-unused-vars
const negated = (r, i = 1, side = 'guestBoard') => at(applyLocks(r)[side], i).negated;
const attack = (a, t) => ({ phase: 'battle', pendingAttack: { by: 'yugi', attackerId: a.id, attackerUid: a.uid, attackerIndex: 1, targetId: t.id, targetUid: t.uid, targetIndex: 1 } });
const steps = (c) => parseActions(c).effects[0].steps;

const names = (l) => (l || []).map((c) => c.name).join(',');
const deckOf = (...n) => ({ mainDeck: n.map((x) => (typeof x === 'string' ? card(x, { user: 'kaiba' }) : x)), extraDeck: [] });
const special = (r, theirs, request, random = () => 0) => applySpecial({ room: r, mine: deckOf('Own'), theirs, username: 'yugi', request: { theirTop: true, ...request }, random });

test("Blizzard Warrior and Ancient Telescope: looking changes nothing, then the card goes where it's put", () => {
  const w = card('Blizzard Warrior');
  const r = room(board({ m: [w] }), board()), d = deckOf('A', 'B', 'C');
  assert.equal(names(special(r, d, { name: w.name, id: w.id }).result.top), 'A');
  assert.equal(names(d.mainDeck), 'A,B,C');
  special(r, d, { name: w.name, id: w.id, put: 'bottom' });
  assert.equal(names(d.mainDeck), 'B,C,A');
  assert.throws(() => special(r, d, { name: 'Ancient Telescope', id: 1 }), /isn't yours/);
  assert.throws(() => special(r, d, { name: 'Pot of Greed', id: 1 }), /doesn't look/);
});
test('Peeking Goblin: one to the bottom, the others back on top in the order chosen', () => {
  const g = spell('Peeking Goblin', 'Normal');
  const r = room(board({ s: [g] }), board()), d = deckOf('A', 'B', 'C', 'D');
  const key = (n) => d.mainDeck.find((c) => c.name === n).uid;
  assert.throws(() => special(r, d, { name: g.name, id: g.id, put: [key('A'), key('A'), key('B')] }), /top cards/);
  special(r, d, { name: g.name, id: g.id, put: [key('B'), key('C'), key('A')] });
  assert.equal(names(d.mainDeck), 'C,A,D,B');
});
test('Mental Seeker banishes one; Dark Designator gives them their own card', () => {
  const m = card('Mental Seeker'), s = spell('Dark Designator', 'Normal');
  const r = room(board({ m: [m], s: [s] }), board()), d = deckOf('A', 'B', 'C', 'D');
  special(r, d, { name: m.name, id: m.id, put: d.mainDeck[1].uid });
  assert.equal(names(r.guestBoard.banishedZone), 'B');
  assert.equal(names([...d.mainDeck].sort((a, b) => a.name.localeCompare(b.name))), 'A,C,D');
  assert.equal(special(r, d, { name: s.name, id: s.id, declared: 'c' }).result.hit, true);
  assert.equal(names(r.guestBoard.hand), 'C');
  assert.equal(special(r, d, { name: s.name, id: s.id, declared: 'Zed' }).result.hit, false);
  assert.equal(r.guestBoard.deckCount, 2);
});
test('Conscription: a monster is Summoned to your field and stays theirs; anything else goes to their hand', () => {
  const t = trap('Conscription');
  const r = room(board({ s: [t] }), board()), d = deckOf(card('Wolf', { user: 'kaiba' }), spell('Pot', 'Normal', { user: 'kaiba' }));
  special(r, d, { name: t.name, id: t.id, put: 'defense' });
  const got = at(r.hostBoard, 1);
  assert.deepEqual([got.name, got.user, got.defensePosition, got.specialSummoned], ['Wolf', 'kaiba', true, true]);
  special(r, d, { name: t.name, id: t.id, put: 'attack' });
  assert.equal(names(r.guestBoard.hand), 'Pot');
  assert.equal(d.mainDeck.length, 0);
});
test('D.D. Designator banishes the declared card, or a random one of yours', () => {
  const s = spell('D.D. Designator', 'Normal', { desc: 'Declare 1 card name. Look at your opponent\'s hand, and if they have the declared card in their hand, remove that 1 card from play. If they do not have the declared card in their hand, remove 1 random card in your hand from play.' });
  const r = room(board({ s: [s], hand: [card('Mine')] }), board({ hand: [foe({ name: 'Kuriboh' }), foe({ name: 'Kuriboh' })] }));
  const say = (declared) => applySpecial({ room: r, mine: deckOf('Own'), theirs: deckOf('A'), username: 'yugi', request: { name: s.name, id: s.id, declared }, random: () => 0 });
  say('Kuriboh');
  assert.deepEqual([names(r.guestBoard.banishedZone), r.guestBoard.hand.length], ['Kuriboh', 1]);
  say('Nothing');
  assert.deepEqual([names(r.hostBoard.banishedZone), r.hostBoard.hand.length], ['Mine', 0]);
});
test('Poison Chain sends as many cards as "Iron Chain" monsters, and no more', () => {
  const s = spell('Poison Chain');
  const r = room(board({ m: [card('Iron Chain Repairman'), card('Iron Chain Blaster'), card('Other')], s: [s] }), board()), d = deckOf('A', 'B', 'C');
  const mill = (n) => applySpecial({ room: r, mine: deckOf('Own'), theirs: d, username: 'yugi', request: { name: s.name, id: s.id, mill: n } });
  assert.throws(() => mill(3));
  assert.equal(mill(2).result.milled, 2);
});
test('Splendid Venus and Constellar Belt: no card that negates is offered', () => {
  const jammer = trap('Solemn Judgment', { set: true, user: 'kaiba' });
  const pot = spell('Pot', 'Normal');
  const ask = (m, s, c, kind) => {
    const r = room(board({ m, s }), board({ s: [jammer] }));
    const pending = { by: 'yugi', board: 'hostBoard', kind, name: c.name, id: c.id, uid: c.uid, zone: 'spelltraps', index: 1, at: 1, turn: 3 };
    return [findActivationResponses({ board: r.guestBoard, duel: r.duel, pending, room: r }).length, !!cannotBeNegated(pending, r)];
  };
  assert.deepEqual(ask([], [pot], pot, 'spell'), [1, false]);
  assert.deepEqual(ask([card('Splendid Venus')], [pot], pot, 'spell'), [0, true]);
  assert.deepEqual(ask([card('Splendid Venus', { negated: true })], [pot], pot, 'spell'), [1, false]);
  const light = card('Pollux', { attribute: 'LIGHT' }), dark = card('Skull', { attribute: 'DARK' });
  const belt = spell('Constellar Belt', 'Field');
  assert.equal(ask([light], [belt], light, 'monster')[1], true);
  assert.equal(ask([dark], [belt], dark, 'monster')[1], false);
});
test("Inzektor Crossbow: the monster it's equipped to can't be answered", () => {
  const m = card('Host'), other = card('Other');
  const b = board({ m: [m, other], s: [spell('Inzektor Crossbow - Zektarrow', 'Equip', on(m))] });
  assert.deepEqual([!!sealedBy(m, [b, board()]), !!sealedBy(other, [b, board()])], [true, false]);
});
test('Dododo Bot and Star Eater are unaffected only while they attack', () => {
  const bot = card('Dododo Bot'), t = foe(), by = trap('Mirror Force', { user: 'kaiba' });
  const now = applyLocks(room(board({ m: [bot] }), board({ m: [t] }), attack(bot, t)));
  const a = at(now.hostBoard, 1);
  assert.equal(isUnaffected(a, { by, own: now.hostBoard, other: now.guestBoard }), true);
  assert.equal(isUnaffected(a, { by: a, own: now.hostBoard, other: now.guestBoard }), false);
  const after = applyLocks({ ...now, duel: { ...now.duel, pendingAttack: null } });
  assert.equal(at(after.hostBoard, 1).attackProof, undefined);
});
test('Iron Core Armor, Prototype and Clear Vice Dragon go or pay instead, only when they may', () => {
  const m = card("Koa'ki Meiru Drago"), armor = spell('Iron Core Armor', 'Equip', on(m));
  const save = (boards, c, ctx, index = 1) => { const s = substituteFor(boards, { board: 'hostBoard', zone: 'monsters', index }, c, 'effect', { turn: 3, ...ctx }); return s ? s.line : null; };
  const b = { hostBoard: board({ m: [m], s: [armor] }), guestBoard: board() };
  assert.match(save(b, m, { phase: 'end' }), /Iron Core Armor was sent/);
  assert.equal(save(b, m, { phase: 'main1' }), null);
  const proto = { hostBoard: board({ m: [m, card("Koa'ki Meiru Prototype")] }), guestBoard: board() };
  assert.match(save(proto, m, { phase: 'end' }), /Prototype was destroyed/);
  const v = card('Clear Vice Dragon'), vice = { hostBoard: board({ m: [v], hand: [card('Low', { atk: 100 })] }), guestBoard: board() };
  assert.match(save(vice, v, { byOpponent: true }), /Low was discarded/);
  assert.equal(save(vice, v, { byOpponent: false }), null);
});
test('Des Mosquito and War Arms: their ATK, and what saves them in battle', () => {
  const d = card('Des Mosquito', { counters: 2, atk: 500 }), w = card("Koa'ki Meiru War Arms", { atk: 1900 });
  const eq = card('Eaten', { atk: 1500, equipMonster: true, ...on(w, 2) });
  const r = room(board({ m: [d, w], s: [eq] }), board());
  assert.deepEqual([currentStats(r, 'hostBoard', 1).atk, currentStats(r, 'hostBoard', 2).atk], [1500, 2650]);
  const saved = (c, index) => substituteFor({ hostBoard: r.hostBoard, guestBoard: r.guestBoard }, { board: 'hostBoard', zone: 'monsters', index }, c, 'battle', { turn: 3 });
  assert.deepEqual([saved(d, 1).ops[0].set.counters, saved(w, 2).ops.length], [1, 1]);
});
const texts = (before, after) => findTriggers(before, after, { me: 'yugi', board: 'hostBoard' }).map((t) => t.effect.text);
test('Sword of Kusanagi and Battle Halberd come back only when their monster went where they say', () => {
  const go = (name, to) => {
    const m = card('Host'), e = spell(name, 'Equip', on(m));
    const { equippedTo, ...sent } = e;
    const before = room(board({ m: [m], s: [e] }), board());
    return texts(before, room(board({ graveyard: [sent], ...(to === 'hand' ? { hand: [m] } : {}), ...(to === 'gy' ? { graveyard: [m, sent] } : {}) }), board())).some((t) => /return this card to your hand/.test(t));
  };
  assert.deepEqual(['hand', 'gy', 'deck'].map((to) => go('Sword of Kusanagi', to)), [true, false, false]);
  assert.deepEqual(['hand', 'gy', 'deck'].map((to) => go("Gladiator Beast's Battle Halberd", to)), [false, false, true]);
});
test("Diabolos looks in the opponent's Draw Phase; effects for both turns come up in yours too", () => {
  const phase = (c, p, turnPlayer) => { const b = board({ m: [c] }); return texts(room(b, board(), { phase: 'main2', turnPlayer }), room(b, board(), { phase: p, turnPlayer })).length; };
  assert.deepEqual([phase(card('Diabolos, King of the Abyss'), 'draw', 'kaiba'), phase(card('Diabolos, King of the Abyss'), 'draw', 'yugi')], [1, 0]);
  const linx = card('Worm Linx', { flippedTurn: 1 });
  assert.deepEqual([phase(linx, 'end', 'yugi'), phase(linx, 'end', 'kaiba')], [1, 1]);
});
test("Instead of the normal draw: only what the board allows", () => {
  const kinds = (b) => drawChoices(board(b)).map((c) => `${c.kind}:${c.card.name}`).sort();
  const skull = card('Skull Flame'), tiger = card('Flame Tiger'), head = card('Burning Skull Head');
  assert.deepEqual(kinds({ m: [skull] }), []);
  assert.deepEqual(kinds({ m: [skull], graveyard: [card('X'), head, tiger] }), ['fetch:Skull Flame']);
  assert.equal(drawChoices(board({ m: [skull], graveyard: [card('X'), head] }))[0].index, 1);
  assert.deepEqual(kinds({ graveyard: [tiger, spell('Spirit Burner', 'Equip'), trap('Meteor Flare')] }), ['back:Meteor Flare', 'back:Spirit Burner', 'revive:Flame Tiger']);
  assert.deepEqual(kinds({ s: [spell('Malefic World', 'Field'), trap('Sylvan Waterslide', { set: true })] }), ['random:Malefic World']);
  assert.deepEqual(kinds({ m: [card("Flying Saucer Muusik'i", { negated: true })] }), []);
});
test('Meteor Flare needs your opponent above 3000 LP', () => {
  const e = parseActions(trap('Meteor Flare')).effects[0];
  const problem = (lifePoints) => boardNeedsProblem(e, board(), board({ lifePoints }), null);
  assert.equal(problem(3001), null);
  assert.match(problem(3000), /more than 3000/);
});
test('Sylvan Waterslide answers a direct attack only', () => {
  const s = trap('Sylvan Waterslide', { race: 'Continuous' }), a = foe(), m = card('Mine');
  const attacks = (more) => ({ phase: 'battle', turnPlayer: 'kaiba', pendingAttack: { by: 'kaiba', status: 'declared', at: 1, attackerId: a.id, attackerUid: a.uid, attackerIndex: 1, ...more } });
  const n = (more) => texts(room(board({ m: [m], s: [s] }), board({ m: [a] }), { phase: 'battle', turnPlayer: 'kaiba' }), room(board({ m: [m], s: [s] }), board({ m: [a] }), attacks(more))).length;
  assert.deepEqual([n({ targetId: null, targetIndex: null }), n({ targetId: m.id, targetUid: m.uid, targetIndex: 1 })], [1, 0]);
});
