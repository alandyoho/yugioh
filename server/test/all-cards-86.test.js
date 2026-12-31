import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseActions, applyStep, candidates as listed, withCount } from '../shared/card-actions.js';
import { applyRoomRules } from '../src/rules.js';
let id = 85950;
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

import { attackProblems, spellTrapProof } from '../shared/restrictions.js';
import { damageStepOptions } from '../shared/battle-tricks.js';
import { findActivationResponses, payResponse } from '../shared/activation-responses.js';
import { quietedBy } from '../shared/lockdown.js';
import { boardNeedsProblem } from '../shared/card-actions.js';

const beast = (n) => card(`Crystal Beast Test ${n}`, { crystal: true });
const ruins = (n, more = {}) => { const c = real('Ancient City - Rainbow Ruins'); return [c, board({ s: [...[1, 2, 3, 4, 5].map((i) => (i <= n ? beast(i) : gone)), c], ...more })]; };
const attack = (a, t, by) => ({ by, status: 'declared', attackerIndex: 1, attackerId: a.id, attackerUid: a.uid, attackerName: a.name, targetIndex: 1, targetId: t.id, targetUid: t.uid, targetName: t.name });

test('Rainbow Ruins: what it does by the number of Crystal Beasts', () => {
  const proof = (n) => { const [c, b] = ruins(n); return spellTrapProof(c, [b, board()]); };
  assert.deepEqual([proof(0), proof(1)], [false, true]);
  const [, drawing, summoning] = parseActions(ruins(0)[0]).effects;
  const can = (e, n) => { const [c, b] = ruins(n); return !boardNeedsProblem(e, b, board(), c); };
  assert.deepEqual([can(drawing, 3), can(drawing, 4), can(summoning, 4), can(summoning, 5)], [false, true, false, true]);
  assert.deepEqual([drawing.steps[0].do, drawing.limit.per, summoning.limit.per], ['draw', 'turn', 'turn']);
  const [c, b] = ruins(5), picks = candidates({ mine: b, theirs: board(), step: summoning.steps[0], self: { ...spellAt(c, 6) } });
  assert.equal(picks.length, 5);
});
test('Rainbow Ruins, 2 or more: halves the battle damage you would take', () => {
  const options = (n, foeAtk, used = []) => { const [, b] = ruins(n), a = K('Big', { atk: foeAtk }), t = card('Small', { atk: 1000 }); b.m1[1] = t;
    return damageStepOptions(room(b, board({ m: [a] }), { phase: 'battle', turnPlayer: 'kaiba', used: used.map((u) => ({ ...u, by: 'yugi', turn: 3 })), pendingAttack: attack(a, t, 'kaiba') }), 'defender').filter((o) => /Ruins/.test(o.card.name)); };
  assert.deepEqual([options(1, 3000).length, options(2, 3000).length, options(2, 500).length], [0, 1, 0]);
  assert.equal(options(2, 3000, [{ key: 'Ancient City - Rainbow Ruins#0@spelltraps:6' }]).length, 0);
  assert.deepEqual(options(2, 3000)[0].trick.effect.steps[0].mod, 'half');
});
test('Rainbow Ruins, 3 or more: a Crystal Beast monster sent away negates a Spell or Trap', () => {
  const answers = (n, monster, kind = 'spell') => { const [, b] = ruins(n), bolt = K('Bolt', { type: 'Spell Card' }); b.m1[1] = monster;
    const pending = { by: 'kaiba', board: 'guestBoard', kind, zone: 'spelltraps', index: 1, id: bolt.id, name: 'Bolt', at: 5, turn: 3 };
    const r = room(b, board({ s: [bolt] }), { turnPlayer: 'kaiba', pendingActivation: pending });
    return [findActivationResponses({ board: b, duel: r.duel, pending, room: r }).filter((o) => /Ruins/.test(o.card.name)), b]; };
  assert.deepEqual([answers(2, beast(9))[0].length, answers(3, beast(9))[0].length, answers(3, card('Other'))[0].length, answers(3, beast(9), 'monster')[0].length], [0, 1, 0, 0]);
  const [[o], b] = answers(3, beast(9)), paid = payResponse({ option: o, responder: structuredClone(b), tribute: b.m1[1], turn: 3 });
  assert.deepEqual([M(paid).length, paid.graveyard.map((c) => c.name), S(paid).length], [0, ['Crystal Beast Test 9'], 4]);
});
test('Double Tool C&D: 1000 ATK and a quiet target in your turn, a lure in theirs', () => {
  const host = card('Power Tool Dragon', { atk: 2300 }), tool = real('Double Tool C&D', { equippedTo: { board: 'hostBoard', index: 1, id: host.id, uid: host.uid } });
  const other = card('Bystander'), foe = K('Foe', { atk: 2000 });
  const r = (turnPlayer, more = {}) => room(board({ m: [host, other], s: [tool] }), board({ m: [foe] }), { phase: 'battle', turnPlayer, ...more });
  assert.deepEqual([currentStats(r('yugi'), 'hostBoard', 1).atk, currentStats(r('kaiba'), 'hostBoard', 1).atk, currentStats(r('yugi'), 'hostBoard', 2).atk], [3300, 2300, 1500]);
  const hits = (target, s = [tool]) => attackProblems({ attacker: foe, attackerIndex: 1, target, mine: board({ m: [foe] }), theirs: board({ m: [host, other], s }), turn: 3, duel: r('kaiba').duel }).filter((p) => /Double Tool/.test(p)).length;
  assert.deepEqual([hits(host), hits(other), hits(other, [{ ...tool, negated: true }])], [0, 1, 0]);
  const mine = go(r('yugi'), (n) => { n.duel.pendingAttack = attack(host, foe, 'yugi'); }), theirs = go(r('kaiba'), (n) => { n.duel.pendingAttack = attack(foe, host, 'kaiba'); }, 'kaiba');
  assert.deepEqual([quietedBy(M(mine.guestBoard)[0], mine.duel), quietedBy(M(theirs.guestBoard)[0], theirs.duel)], ['Double Tool C&D', null]);
  const end = (by, a, t, change = () => {}) => { const w = r(by, { pendingAttack: attack(a, t, by) }); return go(w, (n) => { n.duel.pendingAttack = null; change(n); }, by); };
  const left = (n) => M(n.guestBoard).length;
  assert.deepEqual([left(end('kaiba', foe, host)), left(end('kaiba', foe, other)), left(end('yugi', host, foe))], [0, 1, 1]);
  // The equipped monster destroyed by the battle, and the Equip Card with it: still.
  assert.equal(left(end('kaiba', foe, host, (n) => { n.hostBoard.m1[1] = gone; n.hostBoard.graveyard = [host]; })), 0);
  assert.equal(left(end('kaiba', foe, host, (n) => { n.duel.event = { by: 'yugi', kind: 'stopped' }; n.duel.log = [...(n.duel.log || []), { at: Date.now(), text: 'yugi stopped the attack.' }]; })), 1);
});
test('Dice Re-Roll: a mark for the turn, once', () => {
  const [e] = parseActions(real('Dice Re-Roll')).effects;
  assert.deepEqual([e.steps, e.limit.hard], [[{ do: 'lockSelf', kind: 'reRoll', say: 'Once this turn, you can have a die (or dice) rolled again' }], true]);
});
