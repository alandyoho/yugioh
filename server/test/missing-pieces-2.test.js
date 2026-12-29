// Counters by kind, effects from Xyz Materials, Counter Traps, and protections that depend on the source.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, applyStep, withCount, candidates } from '../shared/card-actions.js';
import { applyCounterRule, countersOf, withCounters, kindOn } from '../shared/counters.js';
import { canBeTargeted, attacksAllowed } from '../shared/restrictions.js';
import { simpleAttackProblems, simpleTwice, simpleLockProblems, attackLockOf, snowbound } from '../shared/simple-rules.js';
import { lastingPiercing } from '../shared/lasting-rules.js';
import { shieldFor, swapFor } from '../shared/shields.js';
import { currentStats } from '../shared/stats.js';
import { findTriggers } from '../shared/triggers.js';
import { findMoments } from '../shared/moments.js';

let nextId = 1;
const empty = () => ({ card: { exists: false } });
const make = (type) => (name, more = {}) => { const id = `c${nextId++}`; return { id, uid: `u${id}`, name, type, race: type === 'Effect Monster' ? 'Warrior' : 'Normal', desc: 'x', exists: true, set: false, user: 'yugi', ...more }; };
const mon = (name, more = {}) => make('Effect Monster')(name, { frameType: 'effect', attribute: 'DARK', level: 4, atk: 1000, def: 1000, ...more });
const xyz = (name, materials, more = {}) => mon(name, { type: 'XYZ Monster', frameType: 'xyz', xyzMaterials: materials, ...more });
const st = make('Spell Card');
const trap = make('Trap Card');
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [empty(), ...Array.from({ length: 5 }, (_, i) => m[i] || empty())], st: [empty(), ...Array.from({ length: 6 }, (_, i) => s[i] || empty())], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'joey', hostBoard, guestBoard, duel: { turn: 3, turnPlayer: 'yugi', phase: 'main1', startedAt: 1, ...duel } });
const seen = (before, after, find) => find(before, after, { me: 'yugi', board: 'hostBoard' });

test('a card remembers what kind of counter it holds', () => {
  const m = withCounters(mon('Anyone'), 2, 'Ice');
  assert.deepEqual([kindOn(m), countersOf(m, 'Ice'), countersOf(m, 'Fog'), countersOf(m)], ['Ice', 2, 0, 2]);
  assert.equal(countersOf(withCounters(mon('B'), 1, 'A'), 'A'), 1);
});

test('stats that follow counters', () => {
  const now = (c, foe = board()) => currentStats({ hostBoard: board({ m: [c] }), guestBoard: foe }, 'hostBoard', 1).atk;
  assert.equal(now(mon('Cold Enchanter'), board({ m: [withCounters(mon('X'), 2, 'Ice'), withCounters(mon('Y'), 3, 'Fog')] })), 1600);
  assert.equal(now(mon("Shien's Daredevil")), 1000);
  assert.equal(now(withCounters(mon("Shien's Daredevil"), 1, 'Bushido')), 1300);
  const clocken = withCounters(mon('Morphtronic Clocken'), 2, 'Morph');
  assert.deepEqual([now(clocken), now({ ...clocken, defensePosition: true })], [2000, 1000]);
});

test('each attack that goes through puts a counter on Spacegate, a stopped one does not', () => {
  const gate = trap('Spacegate', { race: 'Continuous', desc: 'Each time a monster your opponent controls attacks or is attacked, place 1 Gate Counter on this card at the end of the Damage Step.' });
  const foe = mon('Foe', { user: 'joey' }), mine = board({ s: [gate] }), theirs = board({ m: [foe] });
  const during = room(mine, theirs, { turnPlayer: 'joey', phase: 'battle', pendingAttack: { by: 'joey', status: 'declared', attackerId: foe.id, attackerUid: foe.uid, attackerIndex: 1, targetIndex: null, targetId: null } });
  const after = (event) => applyCounterRule(during, { ...during, duel: { ...during.duel, pendingAttack: null, ...(event ? { event } : {}) } }).hostBoard.st[1];
  assert.equal(Number(after().counters) || 0, 1);
  assert.equal(Number(after({ by: 'yugi', kind: 'stopped' }).counters) || 0, 0);
});

test('what can target a monster depends on the card doing it', () => {
  const foeTrap = trap('T'), foeSpell = st('S'), foeMon = mon('M'), synchro = mon('Y', { type: 'Synchro Monster', frameType: 'synchro' });
  const can = (card, by, m = [], s = [], byOwner = false, foe = board()) => canBeTargeted(card, { by, byOwner, board: board({ m: [card, ...m], s }), other: foe });
  const titano = mon('Jurrac Titano');
  assert.deepEqual([foeTrap, foeMon, foeSpell].map((by) => can(titano, by)), [false, false, true]);
  const morph = mon('Morphtronic Celfon');
  assert.deepEqual([true, false].map((defensePosition) => can(morph, foeSpell, [mon('Morphtronic Cameran', { defensePosition })])), [false, true]);
  const veil = [st('Xyz Veil', { race: 'Continuous' })];
  assert.deepEqual([can(xyz('X', [mon('a')]), foeSpell, [], veil), can(xyz('X', []), foeSpell, [], veil)], [false, true]);
  const plain = mon('Plain');
  assert.deepEqual([foeSpell, foeMon].map((by) => can(plain, by, [mon('Belial - Marquis of Darkness')])), [false, true]);
  assert.equal(can(plain, foeSpell, [mon('Belial - Marquis of Darkness')], [], true), true);
  const emperor = mon('Meklord Emperor Granel'), fort = [st('Meklord Fortress', { race: 'Field' })];
  assert.deepEqual([synchro, foeMon].map((by) => can(emperor, by, [], fort)), [false, true]);
  const armor = (to) => [st('Metalsilver Armor', { race: 'Equip', equippedTo: { id: to.id, uid: to.uid } })];
  const host = mon('Host');
  assert.equal(can(plain, foeSpell, [host], armor(host)), false);
  assert.equal(can(host, foeSpell, [plain], armor(host)), true);
});

test('Soltite protects its monster from the other player\'s monster effects only', () => {
  const host = mon('Host'), soltite = mon('Metallizing Parasite - Soltite', { equipMonster: true, equippedTo: { id: host.id, uid: host.uid, index: 1 } });
  const boards = [board({ m: [host], s: [soltite] }), board()];
  const saved = (by, byOpponent) => !!shieldFor(host, { cause: 'effect', by, byOpponent, boards, own: boards[0], other: boards[1] });
  assert.deepEqual([saved(mon('M'), true), saved(st('S'), true), saved(mon('M'), false)], [true, false, false]);
});

test('attacks: who can be chosen, who is locked out', () => {
  const a = mon('Attacker'), hits = (target, theirs, mine = board({ m: [a] })) => simpleAttackProblems(a, { mine, theirs, target, attackerIndex: 1, turn: 3, duel: { turn: 3 } }).length;
  const belial = mon('Belial - Marquis of Darkness'), other = mon('Other'), court = board({ m: [belial, other] });
  assert.deepEqual([hits(belial, court), hits(other, court)], [0, 1]);
  const owl = mon('Hunter Owl'), wind = mon('W', { attribute: 'WIND' });
  assert.deepEqual([hits(owl, board({ m: [owl, wind] })), hits(owl, board({ m: [owl] }))], [1, 0]);
  const majio = mon('Majioshaleon');
  assert.deepEqual([hits(majio, board({ m: [majio] }), board({ m: [a], s: [st('S')] })), hits(majio, board({ m: [majio] }))], [1, 0]);
  const iced = withCounters(mon('Iced'), 1, 'Ice'), dragon = mon('Snowdust Dragon');
  assert.deepEqual([snowbound(iced, [board(), board({ m: [dragon] })]), snowbound(mon('Dry'), [board({ m: [dragon] })]), snowbound(iced, [board()])], [true, false, false]);
  assert.equal(simpleTwice(mon('Twinheaded Beast'), board(), board()), true);
  assert.equal(attacksAllowed(mon('Plain')), 1);
});

test('attacks that stop Spells and Traps', () => {
  const beast = mon('Infernity Beast'), host = mon('Vylon Host');
  assert.equal(attackLockOf(beast, board({ m: [beast] }), board()), 'spelltrap');
  assert.equal(attackLockOf(beast, board({ m: [beast], hand: [mon('H')] }), board()), null);
  const filament = st('Vylon Filament', { race: 'Equip', equippedTo: { id: host.id, uid: host.uid } });
  assert.equal(attackLockOf(host, board({ m: [host], s: [filament] }), board()), 'spelltrap');
});

test('Dodger Dragon stops Counter Traps, not other Traps; Photon Cerberus stops every Trap', () => {
  const lock = { kind: 'noTraps', turn: 3, by: 'joey', race: 'Counter' };
  const r = (duel, m = []) => room(board({ m }), board(), duel);
  const stopped = (card, rm) => simpleLockProblems(rm, 'joey', { kind: 'activate', card, effect: { steps: [] } }).length > 0;
  const counter = trap('C', { race: 'Counter' }), normal = trap('N');
  assert.deepEqual([counter, normal].map((c) => stopped(c, r({ locks: [lock] }))), [true, false]);
  assert.equal(stopped(normal, r({}, [mon('Photon Cerberus', { summonedTurn: 3 })])), true);
  assert.equal(stopped(normal, r({}, [mon('Photon Cerberus', { summonedTurn: 3, specialSummoned: true })])), false);
});

test('an Xyz Monster gains effects from its materials when Xyz Summoned', () => {
  const offered = (materials) => seen(room(board(), board()), room(board({ m: [xyz('Any Xyz', materials)] }), board()), findTriggers).map((t) => t.effect.text);
  assert.equal(offered([mon('Gagaga Girl'), mon('Gagaga Magician')]).length, 1);
  assert.equal(offered([mon('Gagaga Girl'), mon('Goblindbergh')]).length, 0);
  assert.match(offered([mon('Heroic Challenger - Extra Sword'), mon('B')])[0], /1000 ATK/);
  const boards = [board(), board()];
  assert.ok(lastingPiercing(xyz('Any', [mon('Bachibachibachi')]), boards));
  assert.equal(lastingPiercing(xyz('Any', []), boards), null);
});

test('Meltiel answers a Counter Trap that resolved, not one that was destroyed', () => {
  const meltiel = mon('Meltiel, Sage of the Sky'), counter = trap('Solemn', { race: 'Counter' });
  const before = room(board({ m: [meltiel], s: [counter] }), board());
  const offered = (gone, s = []) => seen(before, room(board({ m: [meltiel], s, graveyard: [{ ...counter, exists: false, ...gone }] }), board()), findTriggers).filter((t) => t.effect.trigger === 'counterTrap').length;
  assert.equal(offered({}), 1);
  assert.equal(offered({}, [empty(), st('The Sanctuary in the Sky', { race: 'Field' })]), 2);
  assert.equal(offered({ destroyedTurn: 3 }), 0);
});

test('an Equip Card in the graveyard knows its monster was destroyed', () => {
  const host = mon('Host', { def: 700 }), bill = st('Cursed Bill', { race: 'Equip', equippedTo: { id: host.id, uid: host.uid, index: 1 } });
  const before = room(board({ m: [host], s: [bill] }), board());
  const left = { ...bill, exists: false, equippedTo: undefined };
  const after = (gone, more = {}) => room(board({ graveyard: [left, ...(gone ? [{ ...host, exists: false, ...gone }] : [])], ...more }), board());
  assert.equal(seen(before, after({ destroyedTurn: 3 }), findMoments).length, 1);
  assert.equal(seen(before, after({}), findMoments).length, 0);
  const wing = { ...bill, name: "Gladiator Beast's Battle Gladius" };
  const b2 = room(board({ m: [host], s: [wing] }), board());
  const back = (inGY) => room(board({ graveyard: [{ ...left, name: wing.name }, ...(inGY ? [{ ...host, exists: false }] : [])] }), board());
  assert.deepEqual([seen(b2, back(false), findMoments).length, seen(b2, back(true), findMoments).length], [1, 0]);
});

test('cards that pay to save another', () => {
  const swap = (b, at, card, cause) => swapFor({ hostBoard: b, guestBoard: board() }, at, card, cause, {});
  const realm = (counters) => withCounters(st('Realm of Light', { race: 'Field' }), counters, 'Shine');
  const at = { board: 'hostBoard', row: 'st', zone: 'spelltraps', index: 6 };
  const five = Array.from({ length: 5 }, empty);
  assert.ok(swap(board({ s: [...five, realm(2)] }), at, realm(2), 'effect'));
  assert.equal(swap(board({ s: [...five, realm(1)] }), at, realm(1), 'effect'), null);
  const host = mon('Vylon H'), tetra = st('Vylon Tetra', { race: 'Equip', equippedTo: { id: host.id, uid: host.uid } });
  assert.ok(swap(board({ m: [host], s: [tetra] }), { board: 'hostBoard', row: 'm1', zone: 'monsters', index: 1 }, host, 'battle'));
});

test('steps that count the counters a card had', () => {
  const last = [{ card: { counters: 9 } }];
  const step = (name, i, k) => parseActions(name).effects[i].steps[k];
  assert.equal(withCount(step(st('Crystal Tree', { race: 'Continuous' }), 0, 1), board(), last).pick.n, 5);
  assert.equal(withCount(step(st('Diamond-Dust Cyclone', { race: 'Quick-Play' }), 0, 1), board(), last).n, 2);
  const foggy = withCounters(mon('F'), 4, 'Fog'), icy = withCounters(mon('I'), 4, 'Ice');
  const pick = step(st("Diamond-Dust Cyclone", { race: "Quick-Play" }), 0, 0);
  assert.equal(candidates({ step: pick, mine: board({ m: [foggy, icy, withCounters(mon('G'), 3, 'Fog')] }), theirs: board(), source: st('Q') }).length, 1);
  const r = applyStep({ step: step(trap('Updraft'), 0, 0), mine: board({ m: [foggy, icy] }), theirs: board(), picks: [], me: 'yugi', opponent: 'joey', turn: 3 });
  assert.equal(r.moved, 4);
});
