import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions } from '../shared/card-actions.js';
import { attackProblems, flintProof, equipRuleOn, EQUIP_NO_POSITION_CHANGE } from '../shared/restrictions.js';
import { applyRoomRules } from '../src/rules.js';
import { withCount, applyStep, candidates } from '../shared/card-actions.js';
import { shieldFor } from '../shared/shields.js';
import { currentStats } from '../shared/stats.js';
import fs from 'node:fs';
// The app's files aren't next to the server's on the Pi.
const tribute = await import('../../src/utils/tribute.js').catch(() => null);
let id = 65950;
const card = (name, more = {}) => ({ id: ++id, uid: `f${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const off = (c, more = {}) => ({ ...c, exists: false, ...more });
const names = (list) => list.map((c) => c.name).sort();
const lib = JSON.parse(fs.readFileSync(new URL('../data/card-library/cards.json', import.meta.url), 'utf8'));
const real = (name, more = {}) => { const c = (Array.isArray(lib) ? lib : Object.values(lib)).find((x) => x.name === name); return card(name, { ...c, id: c.id, ...more }); };
const M = (r) => r.m1.map((s) => s.card || s).filter((c) => c.exists);
const read = (name, i = 0) => parseActions({ name, type: 'x', desc: 'x' }).effects[i];
const now = (mine, i, theirs = board()) => currentStats(room(mine, theirs), 'hostBoard', i);

const spellCard = (name, more = {}) => card(name, { type: 'Spell Card', frameType: 'spell', race: 'Normal', ...more });
const trapCard = (name, more = {}) => card(name, { type: 'Trap Card', frameType: 'trap', race: 'Normal', ...more });
const S = (r) => r.st.map((s) => s.card || s).filter((c) => c.exists);
const go = (from, change, by = 'kaiba') => { const n = structuredClone(from); change(n); return applyRoomRules(from, n, { by, writer: by }); };
const LINK = (c, by, at, more = {}) => ({ by, board: by === 'yugi' ? 'hostBoard' : 'guestBoard', kind: 'spell', name: c.name, id: c.id, uid: c.uid, zone: 'spelltraps', index: 1, at, turn: 3, ...more });

test('Blast Asmodian: 500 damage once for each Chain a Spell or Trap is added to', () => {
  const first = spellCard('Pot of Greed', { user: 'kaiba' }), t = trapCard('Seven Tools of the Bandit'), jar = trapCard('Solemn Judgment', { user: 'kaiba', set: true, setTurn: 1 });
  const base = room(board({ m: [card('Blast Asmodian')], s: [t] }), board({ s: [first, jar] }));
  base.alwaysAsk = { yugi: true, kaiba: true };
  const one = go(base, (n) => { n.duel.pendingActivation = LINK(first, 'kaiba', 10); });
  assert.equal(one.guestBoard.lifePoints, 8000);
  const two = go(base, (n) => { n.duel.pendingActivation = LINK(t, 'yugi', 11, { kind: 'trap', response: true, chain: [LINK(first, 'kaiba', 10)] }); }, 'yugi');
  assert.equal(two.guestBoard.lifePoints, 7500);
  const three = go(two, (n) => { n.duel.pendingActivation = LINK(jar, 'kaiba', 12, { kind: 'trap', response: true, chain: [LINK(first, 'kaiba', 10), LINK(t, 'yugi', 11, { kind: 'trap' })] }); });
  assert.equal(three.guestBoard.lifePoints, 7500);
  const monster = go(base, (n) => { n.duel.pendingActivation = LINK(card('Foe'), 'yugi', 13, { kind: 'monster', response: true, chain: [LINK(first, 'kaiba', 10)] }); }, 'yugi');
  assert.equal(monster.guestBoard.lifePoints, 8000);
});

test('Powersink Stone: 2 monster effects negate the monsters until the End Phase', () => {
  const m = card('Foe', { user: 'kaiba' }), stone = trapCard('Powersink Stone', { race: 'Continuous' });
  let r = room(board({ s: [stone] }), board({ m: [m] }));
  const count = () => Number(S(r.hostBoard)[0].counters) || 0;
  const act = (at) => go(r, (n) => { n.duel.pendingActivation = LINK(m, 'kaiba', at, { kind: 'monster', zone: 'monsters' }); });
  r = act(20); assert.equal(count(), 1);
  assert.ok(!M(r.guestBoard)[0].negated);
  r = act(21); assert.equal(count(), 2);
  r = go(r, () => {});
  assert.equal(M(r.guestBoard)[0].negated, 'Powersink Stone');
  r = go(r, (n) => { n.duel.phase = 'end'; });
  assert.equal(count(), 0);
  r = go(r, () => {});
  assert.ok(!M(r.guestBoard)[0].negated);
});

test('Morphtronic Lantron: sends effect damage back in Attack Position; no more battle damage after it falls in Defense Position', () => {
  const lan = real('Morphtronic Lantron'), hurt = (n) => { n.hostBoard.lifePoints -= 800; };
  const a = go(room(board({ m: [lan] }), board()), hurt), d = go(room(board({ m: [{ ...lan, defensePosition: true }] }), board()), hurt);
  assert.deepEqual([a.hostBoard.lifePoints, a.guestBoard.lifePoints, d.hostBoard.lifePoints], [8000, 7200, 7200]);
  const foe = card('Foe', { user: 'kaiba' }), fight = (at) => ({ by: 'kaiba', attackerIndex: 1, attackerId: foe.id, attackerUid: foe.uid, targetIndex: null, at });
  const before = room(board({ m: [{ ...lan, defensePosition: true }] }), board({ m: [foe] }), { phase: 'battle', turnPlayer: 'kaiba', pendingAttack: { ...fight(5), targetIndex: 1, targetId: lan.id, targetUid: lan.uid } });
  const fell = go(before, (n) => { n.hostBoard.m1[1] = { exists: false }; n.hostBoard.graveyard = [off(lan)]; n.duel.pendingAttack = null; });
  assert.ok((fell.duel.locks || []).some((l) => l.kind === 'noBattleDamage' && l.by === 'yugi'));
  const again = go(go(fell, (n) => { n.duel.pendingAttack = fight(6); }), (n) => { n.duel.pendingAttack = null; n.hostBoard.lifePoints -= 1500; });
  assert.equal(again.hostBoard.lifePoints, 8000);
  assert.equal(go(fell, hurt).hostBoard.lifePoints, 7200);
});

test('Flint Lock: Flint does nothing to it, and it survives battles while it holds one', () => {
  const lock = real('Flint Lock'), other = card('Other', { atk: 1000 });
  const flint = (to, index) => real('Flint', { equippedTo: { board: 'hostBoard', index, id: to.id, uid: to.uid } });
  const held = board({ m: [lock, other], s: [flint(lock, 1)] }), away = board({ m: [lock, other], s: [flint(other, 2)] });
  assert.deepEqual([now(held, 1).atk, now(away, 2).atk], [Number(lock.atk), 700]);
  assert.equal(equipRuleOn(lock, [held], EQUIP_NO_POSITION_CHANGE), null);
  assert.ok(equipRuleOn(other, [away], EQUIP_NO_POSITION_CHANGE));
  assert.ok(flintProof(lock, { name: 'Flint' }) && !flintProof({ ...lock, negated: true }, { name: 'Flint' }));
  const stops = (own, attacker, i) => attackProblems({ attacker, attackerIndex: i, target: null, mine: own, theirs: board(), turn: 3, duel: { turn: 3, turnPlayer: 'yugi' } }).filter((p) => /Flint/.test(p.replace(/Flint Lock/g, ''))).length;
  assert.deepEqual([stops(held, lock, 1), stops(away, other, 2)], [0, 1]);
  assert.ok(shieldFor(lock, { cause: 'battle', own: held, other: board(), turn: 3 }));
  assert.equal(shieldFor(lock, { cause: 'battle', own: away, other: board(), turn: 3 }), null);
});

test('Ancient Gear Factory: the revealed monster, still in the hand, needs no Tribute this turn', () => {
  const golem = card('Ancient Gear Golem', { level: 8 }), e = read('Ancient Gear Factory'), last = e.steps[2];
  const mine = board({ hand: [golem] }), picks = candidates({ mine, theirs: board(), step: withCount(last, mine, [], 1, null, { theirs: board(), turn: 3 }) });
  const r = applyStep({ mine, theirs: board(), step: last, picks, me: 'yugi', opponent: 'kaiba', turn: 3, self: null });
  assert.equal(r.mine.hand[0].factoryTurn, 3);
  assert.equal(e.steps[1].pick.totalLevel.times, 2);
  if (tribute) assert.deepEqual([3, 4].map((t) => tribute.canSkipTributes(r.mine.hand[0], board(), board(), t)), [true, false]);
});

test('Guts of Steel and Weights & Zenmaisures use the cards the opponent did not choose', () => {
  const guts = parseActions({ name: 'Guts of Steel', type: 'x', desc: 'x' }).effects;
  assert.deepEqual(guts.map((e) => [e.steps.map((s) => s.do), !!e.steps[2].toTheirs, e.steps[3].pick.offeredRest]), [false, true].map((t) => [['choose', 'theirChoiceOf', 'move', 'move'], t, true]));
  const w = read('Weights & Zenmaisures').steps;
  assert.deepEqual([w.map((s) => s.do), w[2].pick.offeredRest, w[3].ifLowerChosen], [['choose', 'theirChoiceOf', 'level', 'draw'], true, true]);
});
