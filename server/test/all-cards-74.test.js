import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseActions, applyStep, candidates as listed, withCount, targetShieldOf, ownNeedsProblem } from '../shared/card-actions.js';
import { lendForAttack } from '../shared/attack-responses.js';
import { findTriggers } from '../shared/triggers.js';
import { applyRoomRules } from '../src/rules.js';
let id = 73950;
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

test('Prepare to Strike Back: offered for a face-up Defense Position monster; right changes it, wrong costs the difference', () => {
  const trap = real('Prepare to Strike Back'), wall = card('Wall', { defensePosition: true, def: 1000 }), foe = K('Foe', { atk: 1800 });
  const offer = (w) => declared(board({ m: [w], s: [trap] }), board({ m: [foe] }), 'kaiba', foe, w).found.filter((t) => t.card.name === trap.name);
  assert.equal(offer(card('Attacker')).length, 0);
  assert.equal(offer(card('Hidden', { set: true, defensePosition: true })).length, 0);
  const [t] = offer(wall); assert.ok(t);
  const mine = board({ m: [wall], s: [trap] }), theirs = board({ m: [foe] }), [, turnIt, hurt] = t.effect.steps;
  const now = (step) => withCount(step, mine, [], 0, null, { theirs, self: t.self, turn: 3 });
  assert.equal(now(hurt).amount, -800);
  const picks = candidates({ mine, theirs, step: turnIt, self: t.self });
  assert.deepEqual(picks.map((o) => [o.card.name, o.side]), [['Wall', 'mine']]);
  assert.equal(!!M(applyStep({ mine, theirs, step: now(turnIt), picks, self: t.self, ...ctx }).mine)[0].defensePosition, false);
});

test('Mutant Mindmaster: their monster attacks another of theirs, then goes back after the Battle Phase', () => {
  const mind = real('Mutant Mindmaster'), a = K('Lent', { atk: 2000 }), b = K('Victim');
  const mine = board({ m: [mind] }), theirs = board({ m: [a, b] });
  const { after, found } = declared(mine, theirs, 'yugi', mind, a);
  assert.equal(found.filter((t) => t.card.name === mind.name).length, 1);
  assert.equal(declared(mine, board({ m: [a] }), 'yugi', mind, a).found.length, 0);
  const at = (n) => ({ index: theirs.m1.findIndex((c) => c.name === n), card: n === 'Lent' ? a : b });
  const r = lendForAttack({ mine, theirs, pending: after.duel.pendingAttack, picked: at('Lent'), next: at('Victim'), ...ctx });
  assert.deepEqual([N(r.mine).sort(), N(r.theirs)], [['Lent', 'Mutant Mindmaster'], ['Victim']]);
  assert.deepEqual([r.pending.attackerId, r.pending.targetId, r.mine.m1[r.pending.attackerIndex].name], [a.id, b.id, 'Lent']);
  assert.match(lendForAttack({ mine, theirs, pending: after.duel.pendingAttack, picked: at('Lent'), next: at('Lent'), ...ctx }).problem, /another/);
  const during = room(r.mine, r.theirs, { phase: 'battle' }), done = structuredClone(during); done.duel.phase = 'main2';
  const back = applyRoomRules(during, done, { by: 'yugi', writer: 'yugi' });
  assert.deepEqual([N(back.hostBoard), N(back.guestBoard).sort()], [['Mutant Mindmaster'], ['Lent', 'Victim']]);
});

test('Dragunity Arma Leyvaten: Summoned by banishing a monster wearing a "Dragunity" card; equips a Dragon', () => {
  const ley = real('Dragunity Arma Leyvaten'), [own, equipIt] = read(ley.name) ? parseActions({ name: ley.name, type: 'x', desc: 'x' }).effects : [];
  const host = card('Host'), plain = card('Plain'), lance = card('Dragunity Phalanx', { equipMonster: true, equippedTo: { id: host.id, uid: host.uid } });
  const mine = board({ m: [host, plain], s: [lance], hand: [ley], graveyard: [card('Old Dragon', { race: 'Dragon', exists: false }), card(ley.name, { race: 'Dragon', exists: false }), card('Bird', { race: 'Winged Beast', exists: false })] });
  assert.deepEqual(candidates({ mine, theirs: board(), step: own.steps[0], self: { side: 'mine', zone: 'hand', index: 0 } }).map((o) => o.card.name), ['Host']);
  assert.deepEqual(candidates({ mine, theirs: board(), step: equipIt.steps[0], self: { side: 'mine', zone: 'monsters', index: 1 } }).map((o) => o.card.name), ['Old Dragon']);
});

test('Dragunity Arma Leyvaten: sent to the graveyard by their effect, one of the monsters it wore can come back', () => {
  const ley = real('Dragunity Arma Leyvaten'), worn = card('Worn Dragon', { race: 'Dragon', equipMonster: true, equippedTo: { id: ley.id, uid: ley.uid } }), other = card('Other', { exists: false });
  const off = (c) => { const { equippedTo, equipMonster, ...rest } = c; return { ...rest, exists: false }; };
  const go = (by) => {
    const before = room(board({ m: [ley], s: [worn], graveyard: [other] }), board(), { turnPlayer: by }), after = structuredClone(before);
    after.hostBoard = board({ graveyard: [other, { ...off(ley), destroyedTurn: 3, left: { from: 'field', to: 'graveyard', by, turn: 3, battle: false } }, off(worn)] });
    after.duel.log = [{ by, text: 'x', at: 1 }]; after.duel.lastBy = by;
    return { after, found: findTriggers(before, after, { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === ley.name) };
  };
  const { after, found } = go('kaiba');
  assert.equal(found.length, 1);
  assert.deepEqual(candidates({ mine: after.hostBoard, theirs: after.guestBoard, step: found[0].effect.steps[0], self: found[0].self }).map((o) => o.card.name), ['Worn Dragon']);
  assert.equal(go('yugi').found.length, 0);
});

test('Orea: a Plant from the hand or field, then as many cards back as Plants excavated, never itself', () => {
  const orea = real('Orea, the Sylvan High Arbiter'), [look, dig] = parseActions({ name: orea.name, type: 'x', desc: 'x' }).effects;
  const mine = board({ m: [orea, card('Weed', { race: 'Plant' }), card('Rock', { race: 'Rock' })], hand: [card('Seed', { race: 'Plant', exists: false })] }), theirs = board({ m: [K('Foe')] }), self = { side: 'mine', zone: 'monsters', index: 1, card: orea, id: orea.id, uid: orea.uid };
  const names = candidates({ mine, theirs, step: look.steps[0], self }).map((o) => o.card.name); assert.ok(names.includes('Seed') && names.includes('Weed') && !names.includes('Rock'));
  const back = dig.steps[2]; assert.deepEqual([back.pick.upTo, back.ifDone], [true, true]);
  assert.deepEqual(candidates({ mine, theirs, step: back, self }).map((o) => o.card.name).sort(), ['Foe', 'Rock', 'Weed']);
});

test('Great Dezard: counts its kills; the first shields it from Spells and Traps, the second lets it bring Fushioh Richie', () => {
  const dez = real('Great Dezard'), foe = K('Foe', { atk: 100 }), eff = parseActions({ name: dez.name, type: 'x', desc: 'x' }).effects[0];
  const fight = (d) => {
    const before = room(board({ m: [d] }), board({ m: [foe] }), { phase: 'battle', pendingAttack: { by: 'yugi', attackerIndex: 1, attackerId: d.id, attackerUid: d.uid, targetIndex: 1, targetId: foe.id, targetUid: foe.uid, status: 'declared' } });
    const after = structuredClone(before); after.duel.pendingAttack = null; after.guestBoard = board({ graveyard: [{ ...foe, exists: false }] });
    return M(applyRoomRules(before, after, { by: 'yugi', writer: 'yugi' }).hostBoard)[0];
  };
  assert.equal(targetShieldOf(dez), null);
  const one = fight(dez); assert.equal(one.dezardKills, 1); assert.deepEqual([targetShieldOf(one).spell, targetShieldOf(one).trap, targetShieldOf(one).destroy], [true, true, true]);
  const need = (c) => ownNeedsProblem(eff, board({ m: [c] }), c, { turn: 3 }, board());
  assert.match(need(one), /2 monsters/); assert.equal(need(fight(one)), null);
});

test('Prevention Star: only on a monster turned to Defense this turn; the held monster is stuck, then banished', () => {
  const star = real('Prevention Star'), wall = card('Wall'), still = card('Still', { defensePosition: true }), foe = K('Foe');
  const before = room(board({ m: [wall, still], hand: [star] }), board({ m: [foe] })), after = structuredClone(before); after.hostBoard.m1[1].defensePosition = true;
  const now = applyRoomRules(before, after, { by: 'yugi', writer: 'yugi' }), [on, fall] = parseActions({ name: star.name, type: 'x', desc: 'x' }).effects;
  const self = { side: 'mine', zone: 'spelltraps', index: 1, card: star, id: star.id, uid: star.uid };
  assert.deepEqual(candidates({ mine: now.hostBoard, theirs: now.guestBoard, step: on.steps[0], self }).map((o) => o.card.name), ['Wall']);
  const picks = candidates({ mine: now.hostBoard, theirs: now.guestBoard, step: on.steps[1], self });
  const r = applyStep({ mine: now.hostBoard, theirs: now.guestBoard, step: on.steps[1], picks, self, ...ctx }), held = M(r.theirs)[0];
  assert.equal(held.starredBy, star.uid);
  const host = M(r.mine)[0], worn = { ...star, equippedTo: { board: 'hostBoard', index: 1, id: host.id, uid: host.uid } };
  const up = room(board({ m: [host], s: [worn] }), r.theirs, { turnPlayer: 'kaiba' });
  assert.equal(M(applyRoomRules(up, structuredClone(up), { by: 'kaiba', writer: 'kaiba' }).guestBoard)[0].starredBy, star.uid);
  const lost = structuredClone(up); lost.hostBoard.m1[1] = gone; lost.hostBoard.graveyard = [{ ...host, exists: false, destroyedTurn: 3 }];
  const end = applyRoomRules(up, lost, { by: 'kaiba', writer: 'kaiba' }), free = M(end.guestBoard)[0];
  assert.deepEqual([free.starredBy, free.starredWas, end.hostBoard.graveyard.map((c) => c.name).sort()], [undefined, star.uid, ['Prevention Star', 'Wall']]);
  const [t] = findTriggers(up, end, { me: 'yugi', board: 'hostBoard' }).filter((x) => x.card.name === star.name); assert.ok(t);
  assert.deepEqual(candidates({ mine: end.hostBoard, theirs: end.guestBoard, step: fall.steps[0], self: t.self }).map((o) => o.card.name), ['Foe']);
});
