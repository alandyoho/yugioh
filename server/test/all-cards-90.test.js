import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseActions, attackStepProblem } from '../shared/card-actions.js';
import { applySpecial } from '../src/special-effects.js';
import { seatParasites, settleReturns } from '../src/duelDecks.js';
import { baited } from '../shared/bait-doll.js';
import { findTriggers } from '../shared/triggers.js';
import { applyRoomRules } from '../src/rules.js';
let id = 89950;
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


const names = (l) => l.filter(Boolean).map((c) => c.name);
const row = (cards) => cards.filter((c) => c && c.exists);

test('Parasite Paracide: into their Deck from the field or the graveyard', () => {
  const pest = real('Parasite Paracide', { user: 'yugi' });
  for (const inGrave of [false, true]) {
    const mine = board({ m: inGrave ? [] : [pest] }); if (inGrave) mine.graveyard = [{ ...pest, exists: false }];
    const r = room(mine, board());
    const theirs = { mainDeck: [card('A'), card('B')], extraDeck: [] };
    applySpecial({ room: r, mine: { mainDeck: [], extraDeck: [] }, theirs, username: 'yugi', request: { theirTop: true, name: 'Parasite Paracide', id: pest.id, uid: pest.uid } });
    const there = theirs.mainDeck.find((c) => c.name === 'Parasite Paracide');
    assert.deepEqual([theirs.mainDeck.length, there.parasite, there.user, row(r.hostBoard.m1).length, r.hostBoard.graveyard.length, r.guestBoard.deckCount], [3, true, 'yugi', 0, 0, 3]);
  }
});
test('Parasite Paracide: drawn, it comes to that field, burns, and makes the monsters there Insects', () => {
  const pest = real('Parasite Paracide', { user: 'yugi', parasite: true, exists: false }), foe = card('Foe', { user: 'kaiba' }), own = card('Own');
  const b = seatParasites(board({ m: [foe] }), [pest], { duel: { turn: 3 } }, 'kaiba');
  assert.deepEqual([b.m1[2].name, b.m1[2].defensePosition, b.m1[2].parasite, b.lifePoints], ['Parasite Paracide', true, undefined, 7000]);
  const before = room(board({ m: [own] }), board({ m: [foe] }));
  const after = go(before, (n) => { n.guestBoard = b; });
  assert.deepEqual([after.guestBoard.m1[1].race, after.hostBoard.m1[1].race], ['Insect', 'Warrior']);
  const later = go(after, (n) => { n.guestBoard.m1[2] = gone; });
  assert.equal(later.guestBoard.m1[1].race, 'Warrior');
  const full = seatParasites(board({ m: [1, 2, 3, 4, 5].map((n) => card(`M${n}`)) }), [pest], { duel: { turn: 3 } }, 'kaiba');
  assert.deepEqual([full.graveyard.length, full.lifePoints], [1, 7000]);
});
test("Parasite Paracide: a card effect's draw counts too, and its own player just draws it", () => {
  const pest = real('Parasite Paracide', { user: 'yugi', parasite: true, exists: false });
  const draw = (who) => {
    const r = room(board(), board()), b = who === 'kaiba' ? 'guestBoard' : 'hostBoard';
    r[b].returning = [{ draw: 2 }];
    return settleReturns(r, () => ({ mainDeck: [pest, card('A')], extraDeck: [] }), () => {})[b];
  };
  assert.deepEqual([draw('kaiba').hand.map((c) => c.name), row(draw('kaiba').m1).map((c) => c.name), draw('kaiba').lifePoints], [['A'], ['Parasite Paracide'], 7000]);
  assert.deepEqual([draw('yugi').hand.length, draw('yugi').lifePoints], [2, 8000]);
});
test('Bait Doll: which Set Traps can be activated now', () => {
  const at = (name, mine = {}, theirs = {}) => { const c = real(name); const r = baited(c, { mine: board({ s: [c], ...mine }), theirs: board(theirs), duel: { turn: 3, phase: 'main1', turnPlayer: 'kaiba' }, user: 'yugi', self: { side: 'mine', zone: 'spelltraps', index: 1, card: c } }); return r ? (r.effect ? 'does it' : 'face-up') : 'wrong time'; };
  assert.deepEqual(['Jar of Greed', 'Waboku', 'Mirror Force', 'Solemn Judgment', 'Gravity Bind', 'Compulsory Evacuation Device'].map((n) => at(n)), ['does it', 'does it', 'wrong time', 'wrong time', 'face-up', 'wrong time']);
  assert.equal(at('Compulsory Evacuation Device', {}, { m: [card('X')] }), 'does it');
  assert.equal(baited(real('Dark Hole'), { mine: board(), theirs: board() }), null);
  const [e] = parseActions(real('Bait Doll')).effects;
  assert.deepEqual(e.steps.map((s) => s.do), ['bait', 'move']);
});
test('an attack its own player tried to negate is declared once it goes on', () => {
  const foe = card('Attacker', { user: 'kaiba' }), kuri = real('Number 39: Utopia', { xyzMaterials: [card('Mat')] });
  const pa = (status) => ({ by: 'kaiba', status, attackerIndex: 1, attackerId: foe.id, attackerUid: foe.uid, attackerName: foe.name, targetIndex: 1, targetId: kuri.id, targetUid: kuri.uid });
  const start = room(board({ m: [kuri] }), board({ m: [foe] }), { turnPlayer: 'kaiba', phase: 'battle' });
  const own = go(start, (n) => { n.duel.pendingAttack = pa('own'); }, 'kaiba'), on = go(own, (n) => { n.duel.pendingAttack.status = 'declared'; }, 'kaiba');
  const count = (a, b) => findTriggers(a, b, { me: 'yugi', board: 'hostBoard' }).length;
  const direct = go(start, (n) => { n.duel.pendingAttack = pa('declared'); }, 'kaiba');
  assert.deepEqual([count(start, own), count(own, on)], [0, count(start, direct)]);
});
test('negating your own attack: only while you are being asked, and not offered again after', () => {
  const utopia = real('Number 39: Utopia', { xyzMaterials: [card('Mat')] }), [e] = parseActions(utopia).effects;
  const pa = (status) => ({ by: 'yugi', status, attackerIndex: 1, attackerId: utopia.id, attackerUid: utopia.uid, attackerName: utopia.name, targetIndex: null, targetId: null });
  assert.deepEqual(['own', 'declared'].map((s) => !!attackStepProblem(e, { pendingAttack: pa(s) }, 'yugi')), [false, true]);
  assert.equal(attackStepProblem(e, { pendingAttack: pa('declared') }, 'kaiba'), null);
  const start = room(board({ m: [utopia] }), board(), { turnPlayer: 'yugi', phase: 'battle' });
  const on = go(start, (n) => { n.duel.pendingAttack = pa('declared'); });
  assert.deepEqual(findTriggers(start, on, { me: 'yugi', board: 'hostBoard' }).map((t) => t.card.name), []);
});
