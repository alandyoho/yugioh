import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseActions, applyStep, candidates as listed, withCount, ownNeedsProblem, boardNeedsProblem } from '../shared/card-actions.js';
import { findTriggers } from '../shared/triggers.js';
import { findActivationResponses } from '../shared/activation-responses.js';
import { applySummonWindow } from '../shared/summon-responses.js';
import { attackProblems } from '../shared/restrictions.js';
import { lockProblems } from '../shared/turn-locks.js';
import { findResponses, clashBattle, juniorBattle } from '../shared/attack-responses.js';
import { applyRoomRules } from '../src/rules.js';
let id = 77950;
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


const strike = (r, foe, index, target = null) => { const n = structuredClone(r); n.duel.pendingAttack = { by: 'kaiba', status: 'declared', at: index, attackerIndex: index, attackerId: foe.id, attackerUid: foe.uid, attackerName: foe.name, targetIndex: target, targetId: null }; return applyRoomRules(r, n, { by: 'kaiba', writer: 'kaiba' }); };
const over = (r) => { const n = structuredClone(r); n.duel.pendingAttack = null; return applyRoomRules(r, n, { by: 'kaiba', writer: 'kaiba' }); };
const twice = (mine) => {
  const a = K('First', { atk: 1700, def: 900 }), b = K('Second', { atk: 1200 }), r0 = room(mine, board({ m: [a, b] }), { phase: 'battle', turnPlayer: 'kaiba' });
  const r1 = strike(r0, a, 1), r2 = over(r1), r3 = strike(r2, b, 2);
  return { a, b, r0, r1, r2, r3 };
};

test('Ogre of the Scarlet Sorrow: the second direct attack, with the first attacker\'s ATK and DEF', () => {
  const ogre = real('Ogre of the Scarlet Sorrow'), { r0, r1, r2, r3 } = twice(board({ hand: [ogre] }));
  const found = (x, y) => findTriggers(x, y, { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === ogre.name);
  assert.deepEqual([found(r0, r1).length, found(r2, r3).length], [0, 1]);
  const [t] = found(r2, r3);
  assert.deepEqual(t.self.firstDirect, { atk: 1700, def: 900 });
  assert.deepEqual(withCount(t.effect.steps[1], r3.hostBoard, [], 0, null, { theirs: r3.guestBoard, self: t.self, turn: 3 }).set, { atk: 1700, def: 900 });
  const up = card('Ogre', { soleTargetTurn: 3 }), pal = card('Pal'), mine = board({ m: [K('Foe')] }), theirs = board({ m: [up, pal] });
  const said = (target, turn) => attackProblems({ attacker: mine.m1[1], attackerIndex: 1, target, mine, theirs, turn, duel: { turn, locks: [], turnPlayer: 'kaiba' } }).filter((p) => /only monster/.test(p)).length;
  assert.deepEqual([said(pal, 3), said(up, 3), said(pal, 4)], [1, 0, 0]);
});

test('Confusion Chaff: the two direct attackers battle', () => {
  const chaff = real('Confusion Chaff', { set: true, setTurn: 1 }), mine = board(); mine.st[1] = chaff;
  const { r1, r3 } = twice(mine), offered = (r) => findResponses({ board: r.hostBoard, duel: r.duel, pending: r.duel.pendingAttack, me: 'yugi' }).filter((o) => o.card.name === chaff.name).length;
  assert.deepEqual([offered(r1), offered(r3)], [0, 1]);
  const { r0, r2 } = twice(mine), prompted = (x, y) => findTriggers(x, y, { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === chaff.name && !ownNeedsProblem(t.effect, y.hostBoard, t.card, y.duel)).length;
  assert.deepEqual([prompted(r0, r1), prompted(r2, r3)], [0, 1]);
  const stat = (i) => r3.guestBoard.m1[i], now = clashBattle({ mine: r3.hostBoard, theirs: r3.guestBoard, duel: r3.duel, stat, me: 'yugi' });
  assert.deepEqual([N(now.theirs), now.hurt, now.theirs.lifePoints, now.theirs.graveyard.map((c) => c.name)], [['First'], 500, 7500, ['Second']]);
  const turned = structuredClone(r3.guestBoard); turned.m1[1].defensePosition = true;
  const hid = clashBattle({ mine: r3.hostBoard, theirs: turned, duel: r3.duel, stat: (i) => turned.m1[i], me: 'yugi' });
  assert.deepEqual([N(hid.theirs), hid.hurt], [['Second'], 0]);
});

test('Super Junior Confrontation: the two lowest monsters battle, then the Battle Phase ends', () => {
  const mine = board({ m: [card('Wall', { def: 2000, defensePosition: true }), card('Low', { def: 300, defensePosition: true }), card('Up', { def: 0 })] });
  const theirs = board({ m: [K('Big', { atk: 3000 }), K('Small', { atk: 800 }), K('Down', { atk: 100, defensePosition: true })] });
  const pending = { by: 'kaiba', status: 'responding', attackerIndex: 1, attackerId: theirs.m1[1].id, targetIndex: 3 };
  const now = juniorBattle({ mine, theirs, pending, stat: (side, i) => (side === 'mine' ? mine : theirs).m1[i] }).pending;
  assert.deepEqual([now.attackerName, now.targetName, now.modifiers.endsPhase], ['Small', 'Low', true]);
  assert.ok(juniorBattle({ mine: board(), theirs, pending, stat: () => ({}) }).problem);
  const [e] = effects('Super Junior Confrontation'), hidden = board({ m: [card('Hidden', { set: true, defensePosition: true }), card('Up')] });
  assert.equal(boardNeedsProblem(e, mine, theirs), null); assert.ok(boardNeedsProblem(e, hidden, theirs));
  const r = room(mine, theirs, { phase: 'battle', turnPlayer: 'kaiba', pendingAttack: now });
  assert.equal(over(r).duel.phase, 'main2');
});

test('The Monarchs Awaken: a Tribute Summoned monster, with no Extra Deck', () => {
  const [e] = effects('The Monarchs Awaken'), trap = real('The Monarchs Awaken'), king = card('King', { tributeSummoned: true }), b = board({ m: [king, card('Pal')], s: [trap] }), self = at(trap, 'spelltraps', 1);
  const o = candidates({ mine: b, theirs: board(), step: e.steps[0], self });
  assert.deepEqual(o.map((x) => x.card.name), ['King']);
  const one = applyStep({ mine: b, theirs: board(), step: e.steps[0], picks: o, self, ...ctx }), two = applyStep({ mine: one.mine, theirs: board(), step: e.steps[1], picks: o, self, ...ctx });
  assert.deepEqual([M(two.mine)[0].negated, M(two.mine)[0].unaffectedTurn.turn], [true, true]);
  const said = (n) => lockProblems(room({ ...b, extraDeckCount: n }, board()), 'yugi', { kind: 'activate', card: trap, zone: 'spelltraps' }).filter((p) => /Monarchs Awaken/.test(p)).length;
  assert.deepEqual([said(3), said(0)], [1, 0]);
});

test('Spellbook of Judgment: counts the Spells activated after it, for the End Phase', () => {
  const [, e] = effects('Spellbook of Judgment'), book = real('Spellbook of Judgment', { exists: false, judgeTurn: 3, judged: 0 });
  const r0 = room(board({ graveyard: [book] }), board()), r1 = structuredClone(r0);
  r1.hostBoard.st[1] = card('Spell A', { type: 'Spell Card', race: 'Normal', frameType: 'spell' }); r1.guestBoard.st[1] = K('Set', { type: 'Spell Card', race: 'Normal', set: true });
  const after = applyRoomRules(r0, r1, { by: 'yugi', writer: 'yugi' }), same = applyRoomRules(after, structuredClone(after), { by: 'yugi', writer: 'yugi' });
  assert.deepEqual([after.hostBoard.graveyard[0].judged, same.hostBoard.graveyard[0].judged], [1, 1]);
  assert.ok(ownNeedsProblem(e, r0.hostBoard, book, r0.duel)); assert.equal(ownNeedsProblem(e, after.hostBoard, after.hostBoard.graveyard[0], after.duel), null);
  const step = withCount(e.steps[0], after.hostBoard, [], 0, null, { theirs: board(), self: { zone: 'graveyard', card: { ...book, judged: 2 } }, turn: 3 });
  assert.equal(step.pick.n, 2);
  assert.equal(withCount(e.steps[1], after.hostBoard, [], 2, null, { theirs: board(), self: null, turn: 3 }).pick.filter.levelMax, 2);
});

test('Gishki Vanity, Spell Wall: nothing answers those Summons and attacks', () => {
  const hole = real('Torrential Tribute', { set: true, setTurn: 1, user: 'kaiba' }), guest = board(); guest.st[1] = hole;
  const window = (c, locks) => { const a = room(board(), guest, { locks }), b = structuredClone(a); b.hostBoard.m1[1] = c; return !!applySummonWindow(a, b).duel.pendingSummon; };
  const lock = (more) => [{ by: 'yugi', turn: 3, kind: 'quietSummon', source: 'x', ...more }], ritual = (name) => card(name, { type: 'Ritual Effect Monster', frameType: 'ritual', specialSummoned: true });
  assert.deepEqual([window(card('Mage', { race: 'Spellcaster' }), []), window(card('Mage', { race: 'Spellcaster' }), lock({ race: 'Spellcaster' })), window(card('Knight'), lock({ race: 'Spellcaster' }))], [true, false, true]);
  assert.deepEqual([window(ritual('Evigishki Soul Ogre'), lock({ name: 'Gishki' })), window(ritual('Black Luster Soldier'), lock({ name: 'Gishki' })), window(card('Gishki Abyss'), lock({ name: 'Gishki' }))], [false, true, true]);
  assert.equal(window(ritual('Gishki Zielgigas'), lock({ name: 'Gishki' })), false);
  const spellAt = real('Gishki Aquamirror'), jam = board({ hand: [K('Any')] }); jam.st[1] = real('Magic Jammer', { set: true, setTurn: 1, user: 'kaiba' });
  const answers = (locks) => { const r = room(board({ s: [spellAt] }), jam, { locks }); return findActivationResponses({ board: jam, duel: r.duel, room: r, pending: { by: 'yugi', board: 'hostBoard', kind: 'spell', name: spellAt.name, id: spellAt.id, uid: spellAt.uid, zone: 'spelltraps', index: 1, at: 5, turn: 3 } }).length; };
  assert.deepEqual([answers([]), answers(lock({ name: 'Gishki' }))], [1, 0]);
  const mage = card('Mage', { race: 'Spellcaster', quietAttackTurn: 3 }), foe = K('Foe'), r = room(board({ m: [mage] }), board({ m: [foe] }), { phase: 'battle' }), n = structuredClone(r);
  n.duel.pendingAttack = { by: 'yugi', status: 'declared', attackerIndex: 1, attackerId: mage.id, attackerUid: mage.uid, attackerName: 'Mage', targetIndex: 1, targetId: foe.id, targetUid: foe.uid };
  assert.equal(applyRoomRules(r, n, { by: 'yugi', writer: 'yugi' }).duel.pendingAttack.lockAllFor, 'kaiba');
});
