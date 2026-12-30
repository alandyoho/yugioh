// Round 63: answers that stop an effect's damage or destruction, an after-battle Summon, and copying a banished monster.
import test from 'node:test';
import assert from 'node:assert/strict';
import { findActivationResponses, payResponse, linkFor, applyChainRule, followUpEffect, describeActivationResponse } from '../shared/activation-responses.js';
import { applyResponse, applyModifiers, RESPONSES } from '../shared/attack-responses.js';
import { parseActions, candidates, applyStep } from '../shared/card-actions.js';
import { findTriggers } from '../shared/triggers.js';
import { applyTopRules } from '../shared/top-rules.js';
import { applyRoomRules } from '../src/rules.js';
import { damageTurned } from '../shared/turn-locks.js';
import { runEffect } from '../scripts/bot-brain.js';
let id = 62950;
const card = (name, more = {}) => ({ id: ++id, uid: `f${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const st = (name, more = {}) => card(name, { type: /Trap/.test(more.type || '') ? more.type : 'Trap Card', race: 'Normal', frameType: 'trap', level: undefined, atk: undefined, def: undefined, ...more });
const against = (source, mine, duel = {}) => {
  const kind = /Monster/.test(source.type) ? 'monster' : /Trap/.test(source.type) ? 'trap' : 'spell';
  const c = { ...source, user: 'kaiba' };
  const theirs = board(kind === 'monster' ? { m: [c] } : { s: [c] });
  const pending = { by: 'kaiba', board: 'guestBoard', kind, name: c.name, id: c.id, uid: c.uid, zone: kind === 'monster' ? 'monsters' : 'spelltraps', index: 1, at: 100, turn: 3 };
  return room(mine, theirs, { turnPlayer: 'kaiba', pendingActivation: pending, ...duel });
};
const optionsOf = (r) => findActivationResponses({ board: r.hostBoard, duel: r.duel, pending: r.duel.pendingActivation, room: r });
const answer = (r, name, more = {}) => {
  const option = optionsOf(r).find((o) => o.card.name === name && o.entry);
  assert.ok(option, `${name} is offered`);
  const paid = payResponse({ option, responder: r.hostBoard, turn: 3, ...more });
  const next = { ...r, hostBoard: paid, duel: { ...r.duel, pendingActivation: { ...linkFor({ option, by: 'yugi', board: 'hostBoard', turn: 3, under: r.duel.pendingActivation }), passed: true } } };
  return applyChainRule(r, next);
};
const set = (name, race = 'Counter', more = {}) => trap(name, { race, set: true, setTurn: 1, ...more });
const trap = (name, more = {}) => card(name, { type: 'Trap Card', frameType: 'trap', race: 'Normal', ...more });
const off = (c, more = {}) => ({ ...c, exists: false, ...more });
const names = (list) => list.map((c) => c.name).sort();
const spellCard = (name) => card(name, { type: 'Spell Card', frameType: 'spell', race: 'Normal' });
const io = { take: async () => null, draw: async () => null, put: async () => {} };
const burnFor = (reflect, who = 'opponent') => runEffect({ card: { name: 'Ookazi' }, effect: { steps: [{ do: 'lp', who, amount: -800 }], from: [] }, mine: board({ lifePoints: 8000 }), theirs: board({ lifePoints: 8000 }), self: null, me: 'kaiba', opponent: 'yugi', io, turn: 3, answer: { reflect } });

test('Trap of Board Eraser: no damage to you, then the other player discards 1 card', async () => {
  const done = answer(against(spellCard('Ookazi'), board({ s: [set('Trap of Board Eraser')] })), 'Trap of Board Eraser');
  assert.deepEqual([done.duel.activationAnswer.negated, done.duel.activationAnswer.reflect], [false, 'guard']);
  const step = followUpEffect(done.duel.followUps[0], card('Trap of Board Eraser')).steps[0];
  assert.deepEqual([step.pick.side, step.pick.from, step.pick.theirChoice], ['theirs', ['hand'], true]);
  const hit = await burnFor('guard'), own = await burnFor('guard', 'me');
  assert.deepEqual([hit.theirs.lifePoints, own.mine.lifePoints], [8000, 7200]);
});

test("Ring of Defense: only a Trap's damage, for both players", async () => {
  const mine = () => board({ s: [set('Ring of Defense', 'Quick-Play', { type: 'Spell Card' })] });
  assert.equal(optionsOf(against(spellCard('Ookazi'), mine())).filter((o) => o.entry).length, 0);
  const done = answer(against(trap('Just Desserts', { user: 'kaiba' }), mine()), 'Ring of Defense');
  assert.equal(done.duel.activationAnswer.reflect, 'void');
  assert.equal((await burnFor('void', 'me')).mine.lifePoints, 8000);
  assert.match(describeActivationResponse(optionsOf(against(trap('Just Desserts', { user: 'kaiba' }), mine()))[0].entry), /becomes 0/);
});

test("Damage Eater: from the graveyard, only in the other player's turn", () => {
  const mine = () => board({ graveyard: [off(card('Damage Eater'))] });
  const r = against(spellCard('Ookazi'), mine(), { turnPlayer: 'kaiba' });
  const by = r.duel.pendingActivation.by;
  const theirs = against(spellCard('Ookazi'), mine(), { turnPlayer: by });
  const done = answer(theirs, 'Damage Eater');
  assert.equal(done.duel.activationAnswer.reflect, 'absorb');
  assert.deepEqual([names(done.hostBoard.graveyard), names(done.hostBoard.banishedZone)], [[], ['Damage Eater']]);
  assert.equal(optionsOf(against(spellCard('Ookazi'), mine(), { turnPlayer: by === 'kaiba' ? 'yugi' : 'kaiba' })).length, 0);
});

test("White Hole: answers Dark Hole only, which then destroys only its own player's monsters", async () => {
  const mine = () => board({ s: [set('White Hole', 'Normal')], m: [card('Mine')] });
  assert.equal(optionsOf(against(spellCard('Raigeki'), mine())).filter((o) => o.entry).length, 0);
  assert.equal(answer(against(spellCard('Dark Hole'), mine()), 'White Hole').duel.activationAnswer.reflect, 'spare');
  const hole = { steps: [{ do: 'move', pick: { from: ['monsters'], side: 'either', filter: { kind: 'monster' }, n: 1, all: true, upTo: false }, to: 'graveyard', destroy: true }], from: [] };
  const r = await runEffect({ card: { name: 'Dark Hole' }, effect: hole, mine: board({ m: [card('A', { user: 'kaiba' })] }), theirs: board({ m: [card('B')] }), self: null, me: 'kaiba', opponent: 'yugi', io, turn: 3, answer: { reflect: 'spare' } });
  assert.deepEqual([r.mine.m1.filter((c) => c.exists).length, r.theirs.m1.filter((c) => c.exists).length], [0, 1]);
});

test('Fake Explosion: nothing is destroyed, and the Summon is offered once the battle is over', () => {
  const t = set('Fake Explosion', 'Normal'), sk = off(card('Summon Reactor SK')), att = card('Attacker', { user: 'kaiba', atk: 2000 }), mon = card('Target', { atk: 1000 });
  const pending = { by: 'kaiba', board: 'guestBoard', attackerIndex: 1, targetIndex: 1, attackerId: att.id, targetId: mon.id, at: 9 };
  const r = applyResponse({ option: { card: t, index: 1, from: 'st', entry: RESPONSES['Fake Explosion'] }, defender: board({ s: [t], m: [mon], hand: [sk] }), attacker: board({ m: [att] }), pending, defenderName: 'yugi', attackerName: 'kaiba', turn: 3 });
  assert.equal(r.stop, false);
  const fought = applyModifiers({ attackerDestroyed: true, targetDestroyed: true, damageToDefender: 1000 }, r.modifiers);
  assert.deepEqual([fought.attackerDestroyed, fought.targetDestroyed, fought.damageToDefender], [false, false, 1000]);
  const before = room(r.defender, r.attacker, { phase: 'battle', turnPlayer: 'kaiba', pendingAttack: { ...pending, modifiers: r.modifiers } });
  const still = applyTopRules(before, structuredClone(before), 'kaiba');
  assert.equal((still.duel.followUps || []).length, 0);
  const after = applyTopRules(before, { ...structuredClone(before), duel: { ...before.duel, pendingAttack: null } }, 'kaiba');
  const found = findTriggers(before, after, { me: 'yugi', board: 'hostBoard' }).filter((f) => f.card.name === 'Fake Explosion');
  assert.equal(found.length, 1);
  assert.deepEqual(candidates({ mine: after.hostBoard, theirs: after.guestBoard, step: found[0].effect.steps[0] }).map((o) => o.card.name), ['Summon Reactor SK']);
});

test("Scanner: a banished monster's name and stats until the End Phase; banished if it leaves meanwhile", () => {
  const scan = card('Scanner', { atk: 0, def: 0, level: 1, attribute: 'LIGHT' }), other = off(card('Dark Magician', { user: 'kaiba', attribute: 'DARK', level: 7, atk: 2500, def: 2100 }));
  const step = parseActions({ name: 'Scanner', type: 'x', desc: 'x' }).effects[0].steps[0];
  const mine = board({ m: [scan] }), theirs = board({ banishedZone: [other] }), self = { card: scan, side: 'mine', zone: 'monsters', index: 1, id: scan.id, uid: scan.uid };
  const picks = candidates({ mine, theirs, step, self });
  assert.deepEqual(picks.map((o) => o.card.name), ['Dark Magician']);
  const r = applyStep({ mine, theirs, step, picks, me: 'yugi', opponent: 'kaiba', turn: 3, self });
  const now = r.mine.m1[1];
  assert.deepEqual([now.name, now.attribute, now.level, now.atk, now.def, now.desc], ['Dark Magician', 'DARK', 7, 2500, 2100, 'x']);
  const before = room(r.mine, r.theirs);
  const ended = applyRoomRules(before, { ...structuredClone(before), duel: { ...before.duel, phase: 'end' } }, { by: 'yugi' }).hostBoard.m1[1];
  assert.deepEqual([ended.name, ended.attribute, ended.level, ended.atk, ended.def, ended.copied, ended.banishWhenLeaves], ['Scanner', 'LIGHT', 1, 0, 0, undefined, undefined]);
  const left = applyRoomRules(before, { ...structuredClone(before), hostBoard: { ...structuredClone(r.mine), m1: board().m1, graveyard: [off(now)] } }, { by: 'yugi' }).hostBoard;
  assert.deepEqual([names(left.graveyard), left.banishedZone.map((c) => [c.name, c.atk, c.level])], [[], [['Scanner', 0, 1]]]);
});

test("Nature's Reflection: this turn, the other player's effect damage is theirs", async () => {
  const e = parseActions({ name: "Nature's Reflection", type: 'x', desc: 'x' }).effects[0];
  assert.deepEqual([e.from, e.steps[0].kind], [['spelltraps'], 'damageTurned']);
  const duel = { turn: 3, locks: [{ kind: 'damageTurned', by: 'yugi', turn: 3 }] };
  assert.deepEqual([damageTurned(duel, 'kaiba'), damageTurned(duel, 'yugi'), damageTurned({ ...duel, turn: 4 }, 'kaiba')], [true, false, false]);
  const r = await burnFor(1);
  assert.deepEqual([r.theirs.lifePoints, r.mine.lifePoints], [8000, 7200]);
});
