// Round 55: effects that come back to something from earlier.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, applyStep, ownNeedsProblem, matchesFilter, withCount } from '../shared/card-actions.js';
import { findTriggers } from '../shared/triggers.js';
import { fewerTributes } from '../shared/lasting-rules.js';
import { countdownOf } from '../shared/countdowns.js';
import { attackProblems } from '../shared/restrictions.js';
import { applyTopRules } from '../shared/top-rules.js';
let id = 54950;
const card = (name, more = {}) => ({ id: ++id, uid: `f${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const GONE = { exists: false };
const effectsOf = (name) => parseActions(card(name)).effects;

const run = (step, mine, theirs, picks, more = {}) => applyStep({ mine, theirs, step, picks, me: 'yugi', opponent: 'kaiba', turn: 3, ...more });



const at = (r, i) => { const c = r.hostBoard.m1[i]; return c.card || c; };
const off = (c, more = {}) => ({ ...c, exists: false, ...more });
const phaseOf = (mine, theirs, name, duel = {}) => {
  const before = room(mine, theirs, { phase: 'main2', ...duel });
  return findTriggers(before, { ...before, duel: { ...before.duel, phase: 'end' } }, { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === name).map((t) => t.effect.steps[0].to || t.effect.steps[0].do);
};

const st = (name, more = {}) => card(name, { type: /Trap/.test(more.type || '') ? more.type : 'Trap Card', race: 'Normal', frameType: 'trap', level: undefined, atk: undefined, def: undefined, ...more });
const mon = (r, i, side = 'hostBoard') => { const c = r[side].m1[i]; return c.card || c; };
const lp = (r, side = 'hostBoard') => r[side].lifePoints;
// The attacker (theirs unless mine) battled the target; `after` is the field once damage was dealt.
const battle = ({ mine, foe, after, attacker = 'foe', lose = 0 }) => {
  const [one, two] = attacker === 'foe' ? [foe, mine] : [mine, foe], by = attacker === 'foe' ? 'kaiba' : 'yugi';
  const pa = { by, at: 5, attackerId: one.id, attackerUid: one.uid, attackerIndex: 1, attackerName: one.name, targetId: two.id, targetUid: two.uid, targetIndex: 1, status: 'damageStep' };
  const duel = { turnPlayer: by, phase: 'battle' }, before = room(after.hostWas || board({ m: [mine] }), board({ m: [foe] }), { ...duel, pendingAttack: pa });
  const host = { ...after.host, lifePoints: before.hostBoard.lifePoints - lose };
  return applyTopRules(before, room(host, after.guest, { ...duel, pendingAttack: null }), by);
};

test('Purge Ray looks for the Type and one Rank lower', () => {
  const ray = off(st('Purge Ray', { purgeTurn: 3, purgeRank: 4, purgeRace: 'Warrior' })), e = parseActions(ray).effects[1];
  const step = withCount(e.steps[0], board(), [], 0, null, { theirs: board(), self: { card: ray, zone: 'graveyard' }, turn: 3 });
  const xyz = (rank, race) => card('Number 1', { frameType: 'xyz', type: 'XYZ Monster', level: rank, race });
  assert.deepEqual([xyz(3, 'Warrior'), xyz(4, 'Warrior'), xyz(3, 'Fiend')].map((c) => matchesFilter(c, step.pick.filter)), [true, false, false]);
  const mark = parseActions(ray).effects[0].steps[1], set = withCount(mark, board(), [{ card: xyz(5, 'Dragon') }], 1, null, { theirs: board(), turn: 3 }).set;
  assert.deepEqual([set.purgeRank, set.purgeRace], [5, 'Dragon']);
});

test('Damage Translation counts each effect damage, for as many Tokens', () => {
  const trap = off(st('Damage Translation', { ghostTurn: 3, ghosts: 0 })), before = room(board({ graveyard: [trap] }), board());
  const hit = (r) => applyTopRules(r, { ...r, hostBoard: { ...r.hostBoard, lifePoints: lp(r) - 500 } }, 'kaiba');
  const twice = hit(hit(before)), now = twice.hostBoard.graveyard[0], e = parseActions(trap).effects[1];
  assert.equal(now.ghosts, 2);
  assert.ok(ownNeedsProblem(e, board(), trap, { turn: 3 }, board()));
  assert.equal(ownNeedsProblem(e, board(), now, { turn: 3 }, board()), null);
  const step = withCount(e.steps[0], board(), [], 0, null, { theirs: board(), self: { card: now, zone: 'graveyard' }, turn: 3 });
  assert.equal(applyStep({ mine: board(), theirs: board(), step, picks: [], me: 'yugi', opponent: 'kaiba', turn: 3 }).mine.m1.filter((s) => (s.card || s).exists).length, 2);
});

test('Big Evolution Pill: Dinosaurs without Tributes, until the 3rd End Phase', () => {
  const desc = "After this card's activation, it remains on the field, but destroy it during your opponent's 3rd End Phase.";
  const r = room(board({ s: [st('Big Evolution Pill', { type: 'Spell Card', desc })] }), board());
  assert.deepEqual(countdownOf({ desc }), { kind: 'theirEnd', n: 3 });
  assert.ok(fewerTributes(r, card('Rex', { race: 'Dinosaur', level: 8 }), 'hostBoard') >= 2);
  assert.equal(fewerTributes(r, card('Dragon', { race: 'Dragon', level: 8 }), 'hostBoard'), 0);
  assert.equal(fewerTributes(r, card('Rex', { race: 'Dinosaur', level: 8 }), 'guestBoard'), 0);
});

test('Gamushara: damage when the attacking monster is destroyed by that battle', () => {
  const mine = card('Wall'), foe = card('Foe', { user: 'kaiba', atk: 1700 }), gy = [off(st('Gamushara', { gamuTurn: 3 }))];
  const out = battle({ mine, foe, after: { hostWas: board({ m: [mine], graveyard: gy }), host: board({ m: [mine], graveyard: gy }), guest: board({ graveyard: [off(foe)] }) } });
  assert.equal(lp(out, 'guestBoard'), board().lifePoints - 1700);
  const lived = battle({ mine, foe, after: { hostWas: board({ m: [mine], graveyard: gy }), host: board({ m: [mine], graveyard: gy }), guest: board({ m: [foe] }) } });
  assert.equal(lp(lived, 'guestBoard'), board().lifePoints);
  const trap = st('Gamushara', { set: true, setTurn: 1 }), wall = card('Wall', { defensePosition: true });
  const seen = (m) => { const b = room(board({ m: [m], s: [trap] }), board({ m: [foe] }), { turnPlayer: 'kaiba', phase: 'battle' });
    return findTriggers(b, { ...b, duel: { ...b.duel, pendingAttack: { by: 'kaiba', at: 5, attackerId: foe.id, attackerUid: foe.uid, attackerIndex: 1, targetId: m.id, targetUid: m.uid, targetIndex: 1, status: 'declared' } } }, { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === 'Gamushara').length; };
  assert.deepEqual([seen(wall), seen(card('Wall'))], [1, 0]);
});

test('Mosaic Manticore: only on the turn after its Tribute Summon', () => {
  const [e] = parseActions(card('Mosaic Manticore')).effects, ok = (more, turn) => ownNeedsProblem(e, board(), card('Mosaic Manticore', { summonedTurn: 3, tributes: [{ name: 'A' }], ...more }), { turn }, board()) === null;
  assert.deepEqual([ok({}, 5), ok({}, 7), ok({ tributes: [] }, 5), ok({ specialSummoned: true }, 5)], [true, false, false, false]);
});

test('Alien Mother remembers a monster with an A-Counter it destroyed', () => {
  const beaten = (more) => { const mine = card('Alien Mother'), foe = card('Foe', { user: 'kaiba', ...more }), out = battle({ mine, foe, attacker: 'mine', after: { host: board({ m: [mine] }), guest: board({ graveyard: [off(foe)] }) } }); return [!!out.guestBoard.graveyard[0].mothered, mon(out, 1).motherTurn]; };
  assert.deepEqual([beaten({ aCounter: true, counters: 1 }), beaten({})], [[true, 3], [false, undefined]]);
});

test("Spiders' Lair turns what battled the Insect, until it leaves", () => {
  const mine = card('Bug', { lair: true }), foe = card('Foe', { user: 'kaiba' }), host = board({ m: [mine], s: [st("Spiders' Lair", { type: 'Spell Card' })] });
  const fought = battle({ mine, foe, after: { hostWas: host, host, guest: board({ m: [foe] }) } });
  const ended = applyTopRules(fought, { ...fought, duel: { ...fought.duel, phase: 'main2' } }, 'kaiba'), c = mon(ended, 1, 'guestBoard');
  assert.deepEqual([c.defensePosition, c.noPosition], [true, true]);
  const freed = mon(applyTopRules(ended, { ...ended, hostBoard: board({ m: [mine] }) }, 'yugi'), 1, 'guestBoard');
  assert.ok(!freed.noPosition && !freed.lairFoe);
});

test('Ghostrick Mansion halves damage, except from "Ghostrick" monsters in battle', () => {
  const field = st('Ghostrick Mansion', { type: 'Spell Card', race: 'Field' }), f = (b) => ({ ...b, st: [gone, gone, gone, gone, gone, gone, field] });
  const by = (name) => { const mine = card('Mine'), foe = card(name, { user: 'kaiba' }); return board().lifePoints - lp(battle({ mine, foe, lose: 1000, after: { hostWas: f(board({ m: [mine] })), host: f(board({ m: [mine] })), guest: board({ m: [foe] }) } })); };
  assert.deepEqual([by('Foe'), by('Ghostrick Witch')], [500, 1000]);
  const r = room(f(board()), board());
  assert.equal(lp(applyTopRules(r, { ...r, hostBoard: { ...r.hostBoard, lifePoints: lp(r) - 600 } }, 'kaiba')), lp(r) - 300);
  const me = card('Mine'), hid = card('Hidden', { user: 'kaiba', set: true, defensePosition: true });
  const problems = (target) => attackProblems({ attacker: me, attackerIndex: 1, target, mine: f(board({ m: [me] })), theirs: board({ m: [hid] }), turn: 3, duel: { turn: 3 } }).length;
  assert.deepEqual([problems(hid) > 0, problems(null)], [true, 0]);
});
