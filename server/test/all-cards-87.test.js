import { leavesAfterUse } from '../shared/card-actions.js';
import test from 'node:test';
import { lastCounterAt, lastCounterBattle } from '../shared/attack-responses.js';
import { ownChains, payOwnChain } from '../shared/own-chain.js';
import { findTriggers } from '../shared/triggers.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseActions, applyStep, candidates as listed, withCount } from '../shared/card-actions.js';
import { applyRoomRules } from '../src/rules.js';
let id = 86950;
const card = (name, more = {}) => ({ id: ++id, uid: `f${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const lib = JSON.parse(fs.readFileSync(new URL('../data/card-library/cards.json', import.meta.url), 'utf8'));
const real = (name, more = {}) => { const c = (Array.isArray(lib) ? lib : Object.values(lib)).find((x) => x.name === name); return card(name, { ...c, id: c.id, ...more }); };
const M = (r) => r.m1.map((s) => s.card || s).filter((c) => c.exists);
// As the app does: what a pick means is worked out first.
const candidates = ({ lastPicks = [], ...x }) => listed({ ...x, step: withCount(x.step, x.mine, lastPicks, 0, null, { theirs: x.theirs, self: x.self, turn: 3 }) });
const K = (name, more = {}) => card(name, { user: 'kaiba', ...more });
const N = (b) => M(b).map((c) => c.name);
const ctx = { me: 'yugi', opponent: 'kaiba', turn: 3, boardNames: { mine: 'hostBoard', theirs: 'guestBoard' } };
const go = (before, change, by = 'yugi') => { const next = structuredClone(before); change(next); return applyRoomRules(before, next, { by, writer: by }); };
const S = (b) => b.st.map((s) => s.card || s).filter((c) => c.exists);
import { currentStats } from '../shared/stats.js';
const run = (step, { mine, theirs = board(), picks = [], self = null, moved = 0, declared = null, last = picks }) => applyStep({ mine, theirs, step: withCount(step, mine, last, moved, declared, { theirs, self, turn: 3 }), picks, self, ...ctx });


const spellAt = (c, index = 1) => ({ ...c, zone: 'spelltraps', side: 'mine', index, card: c });


const BOX = "Battlin' Boxer ";
const attack = (a, ai, t, ti, by) => ({ by, status: 'declared', attackerIndex: ai, attackerId: a.id, attackerUid: a.uid, attackerName: a.name, targetIndex: ti, targetId: t.id, targetUid: t.uid, targetName: t.name });
const mon = (c, index = 1) => ({ ...c, zone: 'monsters', side: 'mine', index, card: c });
const names = (l) => l.filter(Boolean).map((c) => c.name);
const set = (n, more = {}) => real(n, { exists: true, set: true, setTurn: 1, ...more });

test('Reclamations and Serial Spell: when they can be chained to your own card', () => {
  const spellCard = card('Pot', { type: 'Spell Card', race: 'Normal' }), trapCard = card('Snare', { type: 'Trap Card', race: 'Normal' }), quick = card('Quick', { type: 'Spell Card', race: 'Quick-Play' });
  const offered = (c, { st = [], hand = [card('Extra')], duel = {} } = {}) => { const b = board({ s: [c, ...st] }); b.hand = hand; const r = room(b, board(), duel); return ownChains({ card: c, self: spellAt(c, 1), board: b, room: r, me: 'yugi' }).map((o) => o.name + ':' + o.from); };
  const all = () => ['Trap Reclamation', 'Spell Reclamation', 'Serial Spell'].map((n) => set(n));
  assert.deepEqual(offered(spellCard, { st: all() }), ['Spell Reclamation:st', 'Serial Spell:st']);
  assert.deepEqual(offered(trapCard, { st: all() }), ['Trap Reclamation:st']);
  assert.deepEqual(offered(quick, { st: all() }), ['Spell Reclamation:st']);
  assert.deepEqual(offered(spellCard, { st: all(), hand: [] }), ['Serial Spell:st']);
  assert.deepEqual(offered(spellCard, { st: [set('Spell Reclamation', { setTurn: 3 })] }), []);
  const inHand = real('Serial Spell', { exists: false });
  assert.deepEqual([offered(spellCard, { hand: [inHand] }), offered(spellCard, { hand: [inHand], duel: { turnPlayer: 'kaiba' } })], [['Serial Spell:hand'], []]);
});
test('Spell Reclamation: 1 card discarded, and the Spell comes back when it is sent away', () => {
  const pot = card('Pot', { type: 'Spell Card', race: 'Normal' }), rec = set('Spell Reclamation'), extra = card('Extra', { exists: false }), keep = card('Keep', { exists: false });
  const b = board({ s: [pot, rec] }); b.hand = [extra, keep];
  const [option] = ownChains({ card: pot, self: spellAt(pot, 1), board: b, room: room(b, board()), me: 'yugi' });
  const paid = payOwnChain({ board: b, option, self: spellAt(pot, 1), discard: extra });
  assert.deepEqual([names(paid.hand), names(paid.graveyard), S(paid)[0].reclaimed], [['Keep'], ['Extra', 'Spell Reclamation'], true]);
  const after = go(room(paid, board()), (n) => { const c = S(n.hostBoard)[0]; n.hostBoard.st[1] = gone; n.hostBoard.graveyard = [...n.hostBoard.graveyard, { ...c, exists: false }]; });
  assert.deepEqual([names(after.hostBoard.hand), names(after.hostBoard.graveyard), after.hostBoard.hand[1].reclaimed], [['Keep', 'Pot'], ['Extra', 'Spell Reclamation'], undefined]);
});
test('Serial Spell: the whole hand is discarded', () => {
  const pot = card('Pot', { type: 'Spell Card', race: 'Normal' }), serial = real('Serial Spell', { exists: false }), b = board({ s: [pot] }); b.hand = [card('A'), serial, card('B')];
  const [option] = ownChains({ card: pot, self: spellAt(pot, 1), board: b, room: room(b, board()), me: 'yugi' });
  const paid = payOwnChain({ board: b, option, self: spellAt(pot, 1) });
  assert.deepEqual([paid.hand.length, names(paid.graveyard), S(paid).length], [0, ['A', 'B', 'Serial Spell'], 1]);
});
test('Last Counter: offered for an attack by or on a Battlin\' Boxer', () => {
  const trap = set('Last Counter'), boxer = card(BOX + 'One'), other = card('Elf'), foe = K('Foe');
  const offers = (by, mine) => { const r = room(board({ m: [mine], s: [trap] }), board({ m: [foe] }), { phase: 'battle', turnPlayer: by });
    const after = structuredClone(r); after.duel.pendingAttack = by === 'yugi' ? attack(mine, 1, foe, 1, by) : attack(foe, 1, mine, 1, by);
    return findTriggers(r, after, { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === trap.name).length; };
  assert.deepEqual([offers('yugi', boxer), offers('kaiba', boxer), offers('kaiba', other)], [1, 1, 0]);
});
test('Last Counter: who can battle, and the battle', () => {
  const one = card(BOX + 'One'), two = card(BOX + 'Two'), guard = card(BOX + 'Guard', { defensePosition: true }), foe = K('Foe', { atk: 2000 });
  const mine = board({ m: [one, two, guard] }), theirs = board({ m: [foe] });
  const at = (p) => lastCounterAt({ mine, theirs, pending: p, me: 'yugi' });
  assert.deepEqual(at(attack(one, 1, foe, 1, 'yugi')).options, [2]);
  assert.deepEqual(at(attack(foe, 1, one, 1, 'kaiba')).options, [2, 3]);
  assert.match(lastCounterAt({ mine: board({ m: [card('Elf')] }), theirs, pending: attack(foe, 1, one, 1, 'kaiba'), me: 'yugi' }).problem, /None of your/);
  const fight = (mineAt, attacking, own, their) => { const r = lastCounterBattle({ mine, theirs, at: mineAt, to: 1, attacking, stat: (side) => (side === 'mine' ? own : their), me: 'yugi', turn: 3 }); return [r.names.length, r.mine.lifePoints, r.theirs.lifePoints]; };
  assert.deepEqual(fight(2, true, { atk: 3500, def: 0 }, { atk: 2000, def: 0 }), [1, 8000, 6500]);
  assert.deepEqual(fight(3, false, { atk: 3500, def: 1500 }, { atk: 2000, def: 0 }), [1, 8000, 8000]);
  assert.deepEqual(fight(3, false, { atk: 3500, def: 2600 }, { atk: 2000, def: 0 }), [0, 8000, 7400]);
  const grown = applyStep({ mine, theirs, step: { do: 'stats', pick: { from: ['monsters'], side: 'mine', n: 1 }, atk: 2000, def: 0 }, picks: [mon(two, 2)], me: 'yugi', opponent: 'kaiba', self: spellAt(real('Last Counter'), 1), boardNames: { mine: 'hostBoard', theirs: 'guestBoard' } });
  assert.equal(currentStats(room(grown.mine, theirs), 'hostBoard', 2).atk, 3500);
});
test('A used Counter Trap leaves the field, like a Normal Trap', () => {
  assert.deepEqual(['Last Counter', 'Trap Reclamation', 'Imperial Custom'].map((n) => leavesAfterUse(real(n))), [true, true, false]);
});
