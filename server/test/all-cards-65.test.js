import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions } from '../shared/card-actions.js';
import { attackProblems } from '../shared/restrictions.js';
import { applyRoomRules } from '../src/rules.js';
import { boardNeedsProblem, withCount, applyStep, candidates } from '../shared/card-actions.js';
import { shieldFor, markSaved } from '../shared/shields.js';
import { currentStats } from '../shared/stats.js';
import { runEffect } from '../scripts/bot-brain.js';
import fs from 'node:fs';
// The app's files aren't next to the server's on the Pi.
const tribute = await import('../../src/utils/tribute.js').catch(() => null);
let id = 64950;
const card = (name, more = {}) => ({ id: ++id, uid: `f${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const off = (c, more = {}) => ({ ...c, exists: false, ...more });
const names = (list) => list.map((c) => c.name).sort();
const lib = JSON.parse(fs.readFileSync(new URL('../data/card-library/cards.json', import.meta.url), 'utf8'));
const real = (name, more = {}) => { const c = (Array.isArray(lib) ? lib : Object.values(lib)).find((x) => x.name === name); return card(name, { ...c, id: c.id, ...more }); };
const io = { take: async () => null, draw: async () => null, put: async () => {} };
const upNames = (b) => b.m1.map((s) => s.card || s).filter((c) => c.exists).map((c) => c.name);
const M = (r) => r.m1.map((s) => s.card || s).filter((c) => c.exists);
const NORMAL = { type: 'Normal Monster', frameType: 'normal' };
const read = (name, i = 0) => parseActions({ name, type: 'x', desc: 'x' }).effects[i];
const use = (c, effect, mine, theirs, at = 1) => runEffect({ card: c, effect, mine, theirs, self: { card: c, zone: 'monsters', index: at, side: 'mine' }, me: 'yugi', opponent: 'kaiba', io, turn: 3 });
const now = (mine, i, theirs = board()) => currentStats(room(mine, theirs), 'hostBoard', i);

test('Get Your Game On! doubles your Elemental HERO and Neo-Spacian monsters only', () => {
  const b = board({ m: [card('Elemental HERO Avian', { atk: 1000 }), card('Neo-Spacian Aqua Dolphin', { atk: 600 }), card('Other', { atk: 500 })], s: [real('Get Your Game On!')] });
  assert.deepEqual([1, 2, 3].map((i) => now(b, i).atk), [2000, 1200, 500]);
});

test('Sword of the Soul-Eater Tributes your other Normal Monsters once, for 1000 ATK each', () => {
  const host = card('Host', { ...NORMAL, atk: 800 }), a = card('A', NORMAL), e = card('E'), b2 = card('B', NORMAL);
  const sword = real('Sword of the Soul-Eater', { race: 'Equip' });
  const before = room(board({ m: [host, a, e, b2] }), board({ m: [card('Foe', { ...NORMAL, user: 'kaiba' })] }));
  const next = structuredClone(before); next.hostBoard.st[1] = { ...sword, equippedTo: { board: 'hostBoard', index: 1, id: host.id, uid: host.uid } };
  const after = applyRoomRules(before, next, { by: 'yugi' });
  assert.deepEqual([names(M(after.hostBoard)), names(after.hostBoard.graveyard), M(after.guestBoard).length], [['E', 'Host'], ['A', 'B'], 1]);
  assert.equal(currentStats(after, 'hostBoard', 1).atk, 2800);
  const later = structuredClone(after); later.hostBoard.m1[2] = card('New', NORMAL);
  assert.equal(M(applyRoomRules(after, later, { by: 'yugi' }).hostBoard).length, 3);
});

test('Morphtronic Magnen Bar: the other two monsters lend their ATK and cannot attack; in Defense Position nobody attacks', async () => {
  const bar = real('Morphtronic Magnen Bar'), a = card('A', { atk: 1500 }), b = card('B', { atk: 700 }), e = read(bar.name);
  const foe = board({ m: [card('Foe', { atk: 3000, user: 'kaiba' })] }), mine = board({ m: [bar, a, b] });
  assert.equal(boardNeedsProblem(e, mine, foe, bar), null);
  assert.ok(boardNeedsProblem(e, board({ m: [bar, a] }), foe, bar));
  assert.ok(boardNeedsProblem(e, board({ m: [bar, a, { ...b, defensePosition: true }] }), foe, bar));
  const r = await use(bar, e, mine, foe);
  assert.equal(now(r.mine, 1, foe).atk, Number(bar.atk) + 2200);
  assert.deepEqual(M(r.mine).map((c) => c.noAttackTurn || null), [null, 3, 3]);
  const tries = (own) => attackProblems({ attacker: a, attackerIndex: 2, target: null, mine: own, theirs: board(), turn: 3, duel: { turn: 3, turnPlayer: 'yugi' } }).filter((p) => /Magnen Bar/.test(p)).length;
  assert.deepEqual([tries(board({ m: [{ ...bar, defensePosition: true }, a] })), tries(board({ m: [bar, a] }))], [1, 0]);
});

test("Cosmic Horror Gangi'el: 1 Tribute if the monster is your opponent's, and an A-Counter each turn", async () => {
  if (tribute) assert.deepEqual([{ controlTaken: true }, {}].map((x) => tribute.tributeWorth(card('T', x), real("Cosmic Horror Gangi'el"))), [2, 1]);
  const g = real("Cosmic Horror Gangi'el"), r = await use(g, read(g.name), board({ m: [g] }), board({ m: [card('Foe', { user: 'kaiba' })] }));
  assert.deepEqual(M(r.theirs).map((c) => [c.counters, !!c.aCounter]), [[1, true]]);
});

test('Stardust Phantom: the chosen Dragon Synchro survives one battle a turn for 800 ATK and DEF', () => {
  const x = { cause: 'battle', own: board(), other: board(), turn: 3 }, d = card('Dragon', { phantomed: true });
  assert.deepEqual(shieldFor(d, x), { by: 'Stardust Phantom', once: true, after: { atk: -800, def: -800 } });
  assert.equal(shieldFor(markSaved(d, 3), x), null);
  assert.ok(shieldFor(markSaved(d, 2), x));
  assert.equal(shieldFor(d, { ...x, cause: 'effect' }), null);
});

test('Brutal Potion: 1000 ATK for effect damage by its player, not for battle damage or a cost', () => {
  const host = card('Host', { atk: 1000 }), potion = real('Brutal Potion', { equippedTo: { board: 'hostBoard', index: 1, id: host.id, uid: host.uid } });
  const base = room(board({ m: [host], s: [potion] }), board());
  const hit = (from, by, duel = {}) => { const n = structuredClone(from); n.guestBoard.lifePoints -= 500; Object.assign(n.duel, duel); return currentStats(applyRoomRules(from, n, { by, writer: by }), 'hostBoard', 1).atk; };
  assert.deepEqual([hit(base, 'yugi'), hit(base, 'kaiba')], [2000, 1000]);
  // The phone then writes its own copy of the row, from before: the gain stays.
  const hurt = structuredClone(base); hurt.guestBoard.lifePoints -= 500;
  const mid = applyRoomRules(base, hurt, { by: 'yugi', writer: 'yugi' }), stale = { ...structuredClone(mid), hostBoard: { ...structuredClone(mid.hostBoard), st: structuredClone(base.hostBoard.st) } };
  const end = applyRoomRules(mid, stale, { by: 'yugi', writer: 'yugi' });
  assert.equal(currentStats(end, 'hostBoard', 1).atk, 2000);
  assert.equal(currentStats({ ...end, duel: { ...end.duel, turn: 4 } }, 'hostBoard', 1).atk, 1000);
  const fight = structuredClone(base); fight.duel.pendingAttack = { by: 'yugi', attackerIndex: 1, attackerId: host.id, targetIndex: null, at: 5 };
  assert.equal(hit(fight, 'yugi', { pendingAttack: null }), 1000);
});

test("The Tyrant Neptune: the Tributed monsters' stats, and one's name and effects", () => {
  const a = { ...card('Alpha', { atk: 2400, def: 1000 }), uid: 'aa' }, old = { ...card('Old', { atk: 100 }), uid: 'bb' };
  const n = real('The Tyrant Neptune', { tributeSummoned: true, tributes: [{ name: 'Alpha', atk: 2400, def: 1000, type: 'Effect Monster', uid: 'aa' }] });
  if (tribute) assert.equal(tribute.tributeWorth(a, n), 2);
  const mine = board({ m: [n], graveyard: [off(old), off(a)] }), self = { ...n, card: n, zone: 'monsters', index: 1, side: 'mine' }, e = read(n.name);
  const go = (own, step, picks = []) => { const ready = withCount(step, own, [], 0, null, { theirs: board(), self, turn: 3 }); return { ready, r: applyStep({ mine: own, theirs: board(), step: ready, picks, me: 'yugi', opponent: 'kaiba', turn: 3, self }) }; };
  const one = go(mine, e.steps[0]).r.mine, copy = go(one, e.steps[1]);
  const found = candidates({ mine: one, theirs: board(), step: copy.ready, self });
  assert.deepEqual(found.map((x) => x.card.name), ['Alpha']);
  const last = go(one, e.steps[1], found).r.mine, s = now(last, 1);
  assert.deepEqual([s.atk, s.def, M(last)[0].name], [2400, 1000, 'Alpha']);
});
