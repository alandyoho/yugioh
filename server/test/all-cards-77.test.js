import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseActions, applyStep, candidates as listed, withCount, ownNeedsProblem, prisonerOf } from '../shared/card-actions.js';
import { findTriggers } from '../shared/triggers.js';
import { damageStepOptions } from '../shared/battle-tricks.js';
import { applyActivationWindow, applyChainRule, findActivationResponses, followUpEffect } from '../shared/activation-responses.js';
import { battleModWrite } from '../shared/attack-responses.js';
import { applyRoomRules } from '../src/rules.js';
let id = 76950;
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


test('Copy Knight: a Normal Monster with the Summoned monster\'s name and Level, and a Trap again once it leaves', () => {
  const trap = real('Copy Knight', { set: true, setTurn: 1 }), hero = card('Marauding Captain', { level: 3 });
  const b = board(); b.st[2] = trap; b.hand = [hero];
  const before = room(b, board()), after = structuredClone(before);
  after.hostBoard.hand = []; after.hostBoard.m1[1] = { ...hero, summonedTurn: 3 };
  const [t] = findTriggers(before, after, { me: 'yugi', board: 'hostBoard' }).filter((x) => x.card.name === 'Copy Knight');
  assert.ok(t && t.flip);
  const mine = structuredClone(after.hostBoard); mine.st[2] = { ...trap, set: false };
  const r = applyStep({ mine, theirs: board(), step: t.effect.steps[0], picks: [], self: t.self, ...ctx });
  const copy = M(r.mine).find((c) => c.trapMonster);
  assert.deepEqual([copy.name, copy.level, copy.atk, copy.race, copy.type], ['Marauding Captain', 3, 0, 'Warrior', 'Normal Monster']);
  const now = { ...after, hostBoard: r.mine }, gy = structuredClone(now), i = gy.hostBoard.m1.findIndex((c) => c.trapMonster);
  gy.hostBoard.graveyard.push({ ...gy.hostBoard.m1[i], exists: false }); gy.hostBoard.m1[i] = gone;
  const back = applyRoomRules(now, gy, { by: 'yugi', writer: 'yugi' }).hostBoard.graveyard.at(-1);
  assert.deepEqual([back.name, /Trap/.test(back.type)], ['Copy Knight', true]);
  const weak = structuredClone(before); weak.hostBoard.hand = []; weak.hostBoard.m1[1] = { ...hero, race: 'Fiend', summonedTurn: 3 };
  assert.equal(findTriggers(before, weak, { me: 'yugi', board: 'hostBoard' }).filter((x) => x.card.name === 'Copy Knight').length, 0);
});

test('Forced Requisition: activated by a discard, then your opponent discards as many', () => {
  const found = (set, n) => {
    const b = board(); b.st[2] = real('Forced Requisition', set ? { set: true, setTurn: 1 } : {}); b.hand = [card('A'), card('B'), card('C')];
    const before = room(b, board()), after = structuredClone(before);
    after.hostBoard.graveyard = after.hostBoard.hand.splice(0, n);
    return findTriggers(before, after, { me: 'yugi', board: 'hostBoard' }).filter((x) => x.card.name === 'Forced Requisition');
  };
  const set = found(true, 1), up = found(false, 2);
  assert.deepEqual([set.length, set[0].effect.steps[0].do, up.length, up[0].effect.steps[0].do, found(false, 0).length], [1, 'mark', 1, 'theirStep', 0]);
  const step = withCount(up[0].effect.steps[0], board(), [], 0, null, { theirs: board(), self: up[0].self, turn: 3 });
  assert.equal(step.step.pick.n, 2);
});

test('Desperate Tag: no battle damage, then a Warrior from the hand', () => {
  const tag = real('Desperate Tag');
  const offered = (own) => {
    const mine = card('Own', own), foe = K('Foe', { atk: 2000 }), b = board({ m: [mine] }); b.st[6] = tag;
    const r = room(b, board({ m: [foe] }), { phase: 'battle', turnPlayer: 'kaiba', pendingAttack: { by: 'kaiba', attackerIndex: 1, attackerId: foe.id, attackerUid: foe.uid, targetIndex: 1, targetId: mine.id, targetUid: mine.uid, status: 'damageStep' } });
    return { r, n: damageStepOptions(r, 'target').filter((o) => o.card.name === tag.name).length };
  };
  assert.deepEqual([offered({ atk: 1000 }).n, offered({ atk: 2500 }).n, offered({ def: 1000, defensePosition: true }).n], [1, 0, 0]);
  const { r } = offered({ atk: 1000 }), after = { name: tag.name, id: tag.id, user: 'yugi' };
  const w = battleModWrite(r.duel, 'noDamage', 'yugi', { afterBattle: after })['duel.pendingAttack.modifiers'];
  assert.deepEqual([w.noDamageDefender, w.afterBattle.name], [true, 'Desperate Tag']);
  const was = room(board({ s: [tag], hand: [card('W')] }), board()), now = structuredClone(was);
  now.duel.followUps = [{ ...after, afterBattle: true, target: '', at: 'battle:3', turn: 3 }];
  assert.equal(findTriggers(was, now, { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === tag.name).length, 1);
  const e = followUpEffect({ ...after, afterBattle: true }, tag), warrior = card('W'), b = board({ hand: [warrior, card('Fiend', { race: 'Fiend' })] });
  assert.deepEqual(candidates({ mine: b, theirs: board(), step: e.steps[0] }).map((o) => o.card.name), ['W']);
});

test('Skill Prisoner: a monster effect that targets the guarded card is negated, this turn only', () => {
  const [now, later] = effects('Skill Prisoner'), pal = card('Pal'), b = board({ m: [pal], s: [real('Skill Prisoner')] });
  const step = withCount(now.steps[0], b, [], 0, null, { theirs: board(), self: at(b.st[1], 'spelltraps', 1), turn: 3 });
  const o = candidates({ mine: b, theirs: board(), step, self: at(b.st[1], 'spelltraps', 1) });
  assert.deepEqual(o.map((x) => x.card.name), ['Pal']);
  const kept = applyStep({ mine: b, theirs: board(), step, picks: o, self: at(b.st[1], 'spelltraps', 1), ...ctx }).mine.m1[1];
  const c = kept.card || kept, hit = { pick: { target: true } };
  assert.equal(c.prisonerTurn, 3);
  assert.deepEqual([!!prisonerOf(K('Foe'), hit, [{ card: c }], 3), !!prisonerOf(K('Foe'), hit, [{ card: c }], 4), !!prisonerOf(K('S', { type: 'Spell Card' }), hit, [{ card: c }], 3), !!prisonerOf(K('Foe'), { pick: {} }, [{ card: c }], 3)], [true, false, false, false]);
  const sent = (turn) => ownNeedsProblem(later, b, card('Skill Prisoner', { wentToGrave: { turn } }), { turn: 3 });
  assert.ok(sent(3)); assert.equal(sent(2), null);
});

test('Gagagarush: negates and destroys the monster, then the higher of its ATK and DEF', () => {
  const rush = real('Gagagarush', { set: true, setTurn: 1 }), foe = K('Foe', { atk: 1200, def: 2100 });
  const b = board({ m: [card('Gagaga Magician')] }); b.st[1] = rush;
  const p = { by: 'kaiba', board: 'guestBoard', kind: 'monster', name: foe.name, id: foe.id, uid: foe.uid, zone: 'monsters', index: 1, at: 5, turn: 3 };
  const r = room(b, board({ m: [foe] }), { turnPlayer: 'kaiba', pendingActivation: p });
  const options = (x, q = p) => findActivationResponses({ board: x.hostBoard, duel: x.duel, pending: q, room: x }).filter((o) => o.card.name === rush.name).length;
  assert.deepEqual([options(r), options({ ...r, hostBoard: { ...b, m1: board().m1 } })], [1, 0]);
  const x = { user: 'yugi', id: rush.id, name: rush.name, chosen: [foe.uid], at: 6, turn: 3 }, e = followUpEffect(x, rush), theirs = board({ graveyard: [{ ...foe, exists: false }, K('Other', { atk: 3000 })] });
  const got = candidates({ mine: board(), theirs, step: e.steps[0] });
  assert.deepEqual(got.map((o) => o.card.name), ['Foe']);
  assert.equal(withCount(e.steps[1], board(), got, 1, null, { theirs, turn: 3 }).amount, -2100);
});

test('Fabled Dianaira: the first Normal Spell each turn becomes a discard', () => {
  const run = (more = {}, duel = {}, queen = {}) => {
    const p = { by: 'kaiba', board: 'guestBoard', kind: 'spell', normal: true, name: 'Raigeki', id: 9, at: 5, turn: 3, ...more };
    const before = room(board({ m: [real('Fabled Dianaira', queen)] }), board(), { turnPlayer: 'kaiba', pendingActivation: p, ...duel });
    const next = structuredClone(before); next.duel.pendingActivation.passed = true;
    return applyChainRule(before, next).duel;
  };
  const d = run();
  assert.equal(d.activationAnswer.retarget.where, 'dianaira');
  assert.ok(d.used.some((u) => u.by === 'yugi' && u.turn === 3));
  // Nobody could answer it: the server settles it at once.
  const open = room(board({ m: [real('Fabled Dianaira')] }), board(), { turnPlayer: 'kaiba' }), sent = structuredClone(open);
  sent.duel.pendingActivation = { by: 'kaiba', board: 'guestBoard', kind: 'spell', normal: true, name: 'Raigeki', id: 9, at: 5, turn: 3 };
  assert.equal(applyActivationWindow(open, sent).duel.activationAnswer.retarget.where, 'dianaira');
  assert.deepEqual([run({ normal: undefined }).activationAnswer.retarget, run({}, { used: d.used }).activationAnswer.retarget, run({}, {}, { negated: true }).activationAnswer.retarget], [undefined, undefined, undefined]);
});
