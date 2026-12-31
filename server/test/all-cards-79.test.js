import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseActions, applyStep, candidates as listed, withCount, effectsUsableFrom, ownNeedsProblem } from '../shared/card-actions.js';
import { lockProblems, effectActions } from '../shared/turn-locks.js';
import { settleReturns } from '../src/duelDecks.js';
import { shotBattle } from '../shared/attack-responses.js';
import { applyRoomRules } from '../src/rules.js';
let id = 78950;
const card = (name, more = {}) => ({ id: ++id, uid: `f${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const lib = JSON.parse(fs.readFileSync(new URL('../data/card-library/cards.json', import.meta.url), 'utf8'));
const real = (name, more = {}) => { const c = (Array.isArray(lib) ? lib : Object.values(lib)).find((x) => x.name === name); return card(name, { ...c, id: c.id, ...more }); };
const M = (r) => r.m1.map((s) => s.card || s).filter((c) => c.exists);
const read = (name, i = 0) => parseActions({ name, type: 'x', desc: 'x' }).effects[i];
// As the app does: what a pick means is worked out first.
const candidates = ({ lastPicks = [], ...x }) => listed({ ...x, step: withCount(x.step, x.mine, lastPicks, 0, null, { theirs: x.theirs, self: x.self, turn: 3 }) });
const K = (name, more = {}) => card(name, { user: 'kaiba', ...more });
const N = (b) => M(b).map((c) => c.name);
const ctx = { me: 'yugi', opponent: 'kaiba', turn: 3, boardNames: { mine: 'hostBoard', theirs: 'guestBoard' } };


// An attack declared by `by`, as the watching player's phone sees it.
const declared = (hostBoard, guestBoard, by, attacker, target) => {
  const before = room(hostBoard, guestBoard, { phase: 'battle', turnPlayer: by }), after = structuredClone(before);
  after.duel.pendingAttack = { by, status: 'declared', attackerIndex: 1, attackerId: attacker.id, attackerUid: attacker.uid, attackerName: attacker.name, targetIndex: target ? 1 : null, targetId: target ? target.id : null, targetUid: target ? target.uid : null, targetName: target ? target.name : null };
  return { after, found: findTriggers(before, after, { me: 'yugi', board: 'hostBoard' }) };
};

const effects = (name) => parseActions({ name, type: 'x', desc: 'x' }).effects;

const at = (c, zone, index) => ({ side: 'mine', zone, index, card: c, id: c.id, uid: c.uid });


const stored = (names) => { const d = {}; const get = (u) => (d[u] = d[u] || { mainDeck: names.map((n) => card(n)), extraDeck: [] }); return { d, get, put: (u, x) => { d[u] = x; } }; };

test('Diamond Dude: the excavated Normal Spell works from the graveyard next turn, without its cost', () => {
  const [e] = effects('Destiny HERO - Diamond Dude');
  assert.deepEqual([e.steps[0].do, e.steps[0].dude], ['excavateTop', true]);
  const pot = real('Pot of Greed', { exists: false }), sent = { ...pot, dudeTurn: 5 };
  assert.equal(effectsUsableFrom(pot, 'graveyard').length, 0);
  const [later] = effectsUsableFrom(sent, 'graveyard');
  assert.equal(later.steps[0].do, 'draw');
  assert.ok(ownNeedsProblem(later, board(), sent, { turn: 3 })); assert.equal(ownNeedsProblem(later, board(), sent, { turn: 5 }), null);
  const paid = { ...real('Lightning Vortex', { exists: false }), dudeTurn: 5 };
  assert.ok(effectsUsableFrom(paid, 'graveyard').every((x) => x.steps.every((s) => !s.cost)));
});

test('Equip Shot: the two monsters battle in Attack Position', () => {
  const mine = board({ m: [card('Knight', { atk: 1800 })] }), theirs = board({ m: [K('Ogre', { atk: 1500 })] });
  const go = (a, b) => shotBattle({ mine, theirs, at: 1, to: 1, stat: (side) => ({ atk: side === 'mine' ? a : b }), me: 'yugi', turn: 3 });
  const win = go(1800, 1500), lose = go(1000, 1500), tie = go(1500, 1500), none = go(0, 0);
  assert.deepEqual([win.names, win.theirs.lifePoints, win.mine.lifePoints, win.theirs.graveyard.length], [['Ogre'], 7700, 8000, 1]);
  assert.deepEqual([lose.names, lose.mine.lifePoints, lose.mine.graveyard.length], [['Knight'], 7500, 1]);
  assert.deepEqual([tie.names.length, tie.hurt, none.names.length], [2, 0, 0]);
});

test('Bujintervention: the destroyed monster and every copy are banished', () => {
  const [e] = effects('Bujintervention'); assert.deepEqual(e.steps[0].set, { bujinTurn: 'turn' });
  const run = (atk) => {
    const bujin = card('Bujin Yamato', { atk: 1800, bujinTurn: 3 }), foe = K('Foe', { atk }), copyIn = K('Foe'), other = K('Other');
    const guest = board({ m: [foe], hand: [copyIn, other], graveyard: [K('Foe', { exists: false })] });
    const pa = { by: 'yugi', status: 'declared', at: 7, attackerIndex: 1, attackerId: bujin.id, attackerUid: bujin.uid, targetIndex: 1, targetId: foe.id, targetUid: foe.uid };
    const a = room(board({ m: [bujin] }), guest, { phase: 'battle', pendingAttack: pa }), b = structuredClone(a);
    b.duel.pendingAttack = null; b.duel.lastBattle = { ...pa }; b.guestBoard.m1[1] = { card: { exists: false } }; b.guestBoard.graveyard.push({ ...foe, exists: false, destroyedTurn: 3 });
    return applyRoomRules(a, b, { by: 'yugi', writer: 'yugi' });
  };
  const hit = run(1800);
  assert.deepEqual([hit.guestBoard.graveyard.length, hit.guestBoard.hand.map((c) => c.name), hit.guestBoard.banishedZone.length], [0, ['Other'], 3]);
  const s = stored(['Foe', 'Else', 'Foe']), out = settleReturns(hit, s.get, s.put);
  assert.deepEqual([s.d.kaiba.mainDeck.map((c) => c.name), out.guestBoard.banishedZone.length], [['Else'], 5]);
  assert.equal(run(1700).guestBoard.graveyard.length, 2);
});

test('Admiration of the Thousands: Xyz Monsters of both graveyards become the materials', () => {
  const xyz = (n, r, more) => card(n, { type: 'XYZ Monster', frameType: 'xyz', level: r, exists: false, ...more });
  const [e] = effects('Rank-Up-Magic Admiration of the Thousands'), mine = board({ graveyard: [xyz('A', 4), xyz('B', 5)] }), theirs = board({ graveyard: [xyz('C', 4, { user: 'kaiba' }), xyz('D', 3, { user: 'kaiba' })] });
  const a = candidates({ mine, theirs, step: e.steps[0], self: null }); assert.equal(a.length, 2);
  const second = withCount(e.steps[1], mine, [a[0]], 0, null, { theirs, self: null, turn: 3 }), c = listed({ mine, theirs, step: second, self: null });
  assert.deepEqual(c.map((o) => o.card.name), ['C']);
  const up = withCount(e.steps[3], mine, [a[0], c[0]], 0, null, { theirs, self: null, turn: 3 }), extra = [xyz('Number C39: Utopia Ray', 5), xyz('CXyz Test', 4), xyz('Plain', 5)];
  const o = listed({ mine, theirs, extraDeck: extra, step: up, self: null }); assert.deepEqual(o.map((x) => x.card.name), ['Number C39: Utopia Ray']);
  const r = applyStep({ mine, theirs, step: up, picks: o.map((x) => ({ ...x, zone: 'taken' })), self: null, position: 'attack', ...ctx });
  assert.deepEqual([M(r.mine)[0].xyzMaterials.map((x) => [x.name, x.user]), r.mine.graveyard.map((x) => x.name), r.theirs.graveyard.map((x) => x.name)], [[['A', 'yugi'], ['C', 'kaiba']], ['B'], ['D']]);
});

test('The End of Anubis: nothing targets the graveyard or activates there', () => {
  const said = (m, action) => lockProblems(room(board(), board({ m })), 'yugi', action).filter((p) => /Anubis/.test(p)).length, anubis = real('The End of Anubis', { user: 'kaiba' });
  assert.ok(effectActions(parseActions(real('Monster Reborn')).effects[0]).includes('aimGrave')); assert.ok(!effectActions(parseActions(real('Pot of Greed')).effects[0]).includes('aimGrave'));
  assert.deepEqual([said([anubis], { kind: 'aimGrave' }), said([], { kind: 'aimGrave' }), said([{ ...anubis, negated: true }], { kind: 'aimGrave' })], [1, 0, 0]);
  const wolf = card('Wolf', { exists: false });
  assert.deepEqual([said([anubis], { kind: 'activate', card: wolf, zone: 'graveyard' }), said([anubis], { kind: 'activate', card: wolf, zone: 'monsters' })], [1, 0]);
});

test('Out of the Blue: goes when its opponent targets a card in a graveyard', () => {
  const blue = real('Out of the Blue'), a = room(board({ s: [blue] }), board({ graveyard: [K('X'), K('Y')] })), b = structuredClone(a), own = structuredClone(a);
  b.duel.graveAim = { by: 'kaiba', at: 9 }; own.duel.graveAim = { by: 'yugi', at: 9 };
  const out = applyRoomRules(a, b, { by: 'kaiba', writer: 'kaiba' }), same = applyRoomRules(a, own, { by: 'yugi', writer: 'yugi' });
  assert.deepEqual([out.hostBoard.graveyard.map((c) => c.name), out.guestBoard.graveyard.length, out.guestBoard.returning.length], [['Out of the Blue'], 0, 2]);
  assert.equal(same.hostBoard.graveyard.length, 0);
});
