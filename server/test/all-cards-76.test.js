import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseActions, applyStep, candidates as listed, withCount, controlsNow, notePaid, boardNeedsProblem } from '../shared/card-actions.js';
import { findTriggers } from '../shared/triggers.js';
import { damageStepOptions } from '../shared/battle-tricks.js';
import { laterEntry } from '../shared/later.js';
import { applyRoomRules } from '../src/rules.js';
let id = 75950;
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

test('Catapult Zone: only when your monster would be destroyed by battle', () => {
  const zone = real('Catapult Zone'), [e] = effects(zone.name);
  const offered = (own, foe, role) => {
    const mine = card('Own', own), other = K('Foe', foe), b = board({ m: [mine] }); b.st[6] = zone;
    const [by, a, t] = role === 'attacker' ? ['yugi', mine, other] : ['kaiba', other, mine];
    const r = room(b, board({ m: [other] }), { phase: 'battle', turnPlayer: by, pendingAttack: { by, attackerIndex: 1, attackerId: a.id, attackerUid: a.uid, targetIndex: 1, targetId: t.id, targetUid: t.uid, status: 'damageStep' } });
    return damageStepOptions(r, role).filter((o) => o.card.name === zone.name).length;
  };
  assert.deepEqual([offered({ atk: 1000 }, { atk: 1500 }, 'attacker'), offered({ atk: 1000 }, { atk: 1000 }, 'target'), offered({ atk: 2000 }, { atk: 1500 }, 'target')], [1, 1, 0]);
  assert.deepEqual([offered({ atk: 1000 }, { def: 2000, defensePosition: true }, 'attacker'), offered({ def: 1000, defensePosition: true }, { atk: 1500 }, 'target'), offered({ def: 1500, defensePosition: true }, { atk: 1500 }, 'target')], [0, 1, 0]);
  assert.deepEqual(candidates({ mine: board(), theirs: board(), mainDeck: [card('Stone', { race: 'Rock' }), card('Other')], step: e.steps[0] }).map((o) => o.card.name), ['Stone']);
});

test('Serpentine Princess: only when she goes back into the Deck', () => {
  const lady = real('Serpentine Princess');
  const goes = (more, was = {}) => { const before = room(board({ m: [{ ...lady, ...was }] }), board()), after = structuredClone(before); after.hostBoard = board(more); return findTriggers(before, after, { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === lady.name).length; };
  assert.deepEqual([goes({}), goes({ graveyard: [{ ...lady, exists: false }] }), goes({ hand: [lady] }), goes({ m: [card('Xyz', { xyzMaterials: [lady] })] }), goes({}, { set: true })], [1, 0, 0, 0, 0]);
});

test('Trap of Darkness: Normal Traps the app can use without a trigger, at 3000 LP or less', () => {
  const [e] = effects('Trap of Darkness'), grave = ['Dust Tornado', 'Mirror Force', 'Trap of Darkness', 'Call of the Haunted'].map((n) => real(n, { exists: false }));
  assert.deepEqual(candidates({ mine: board({ graveyard: grave }), theirs: board(), step: e.steps[0] }).map((o) => o.card.name), ['Dust Tornado']);
  const need = (lifePoints) => boardNeedsProblem(e, board({ lifePoints }), board(), real('Trap of Darkness'));
  assert.ok(need(3100)); assert.equal(need(3000), null);
});

test('Life Absorbing Machine: half of what you paid during your last turn', () => {
  const box = real('Life Absorbing Machine'), [e] = effects(box.name);
  const paid = notePaid(notePaid(board({ s: [box] }), 1000, 3), 500, 3), other = board({ s: [card('Other')] });
  assert.equal(notePaid(other, 500, 3), other);
  const half = (turn, mine) => withCount(e.steps[0], mine, [], 0, null, { theirs: board(), self: at(box, 'spelltraps', 1), turn }).amount;
  assert.deepEqual([half(5, paid), half(6, paid), half(5, notePaid(paid, 700, 5))], [750, 0, 750]);
  const stands = (mine) => { const before = room(mine, board(), { turn: 5, phase: 'draw' }), after = structuredClone(before); after.duel.phase = 'standby'; return findTriggers(before, after, { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === box.name).length; };
  assert.deepEqual([stands(paid), stands(board({ s: [box] }))], [1, 0]);
});

test('Royal Writ of Taxation: 1000 damage at the end of your next turn, to one player or the other', () => {
  const entry = laterEntry({ turn: 4, turnPlayer: 'kaiba' }, { do: 'later', at: 'end', whose: 'mine', nth: 1, kind: 'writ', amount: 1000, named: 'Seen' }, { me: 'yugi', ids: [], source: 'Royal Writ of Taxation' });
  assert.deepEqual([entry.turn, entry.named, entry.amount], [5, 'Seen', 1000]);
  const ends = (later) => { const before = room(board(), board(), { turn: 5, phase: 'main2', later: [later] }), after = structuredClone(before); after.duel.phase = 'end'; const r = applyRoomRules(before, after, { by: 'yugi', writer: 'yugi' }); return [r.hostBoard.lifePoints, r.guestBoard.lifePoints]; };
  assert.deepEqual([ends(entry), ends({ ...entry, met: true })], [[8000, 7000], [7000, 8000]]);
  const plays = (change) => { const before = room(board(), board(), { turn: 4, turnPlayer: 'kaiba', later: [entry] }), after = structuredClone(before); change(after); return !!applyRoomRules(before, after, { by: 'kaiba', writer: 'kaiba' }).duel.later[0].met; };
  assert.deepEqual([plays((r) => { r.duel.normalSummon = { turn: 4, by: 'kaiba', name: 'Seen' }; }), plays((r) => { r.guestBoard.st[1] = K('Seen', { type: 'Spell Card', race: 'Continuous' }); }), plays((r) => { r.guestBoard.st[1] = K('Seen', { type: 'Spell Card', set: true }); })], [true, true, false]);
});

test('High Tide on Fire Island: WATER, then FIRE, each only for what you control', () => {
  const [e] = effects('High Tide on Fire Island'), sea = card('Sea', { attribute: 'WATER', level: 7 }), sun = card('Sun', { attribute: 'FIRE', level: 7 });
  const runs = (m, moved = 1) => e.steps.map((st) => controlsNow(st, board({ m }), moved));
  assert.deepEqual([runs([sea]), runs([sun]), runs([sea], 0)], [[true, true, false, true], [false, false, true, true], [true, false, false, false]]);
  const need = (m) => boardNeedsProblem(e, board({ m }), board(), real('High Tide on Fire Island'));
  assert.equal(need([sea]), null); assert.ok(need([card('Small', { attribute: 'WATER' })])); assert.ok(need([card('Earth', { level: 8 })]));
  const tide = real('High Tide on Fire Island', { set: true }), fish = ['A', 'B'].map((n) => card(n, { attribute: 'WATER', exists: false })), old = card('Old', { attribute: 'WATER', exists: false });
  const pays = (type) => { const before = room(board({ m: [sea], s: [tide], hand: fish, graveyard: [old] }), board()), after = structuredClone(before); after.hostBoard.hand = []; after.hostBoard.graveyard = [old, ...fish]; after.duel.missedTiming = { ids: fish.map((c) => c.id), uids: fish.map((c) => c.uid), at: 9, source: { name: 'Sea', type } }; return applyRoomRules(before, after, { by: 'yugi', writer: 'yugi' }).hostBoard; };
  const step = (b) => withCount(e.steps[0], b, [], 0, null, { theirs: board(), turn: 3 });
  const mine = pays('Effect Monster'); assert.equal(step(mine).pick.n, 2);
  assert.deepEqual(candidates({ mine, theirs: board(), step: e.steps[0] }).map((o) => o.card.name), ['A', 'B']);
  assert.deepEqual(candidates({ mine: pays('Spell Card'), theirs: board(), step: e.steps[0] }), []);
});
