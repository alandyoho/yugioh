// The last single cards the audit of 1 January 2027 found.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadLibrary } from './support/library.js';
import { parseActions, ownNeedsProblem, applyStep } from '../shared/card-actions.js';
import { findTriggers } from '../shared/triggers.js';
import { applyTopRules } from '../shared/top-rules.js';
import { battleStats } from '../shared/stats.js';
import { equipStopsAttack } from '../shared/restrictions.js';

const library = loadLibrary();
const skip = !library.length && 'needs the card library';
const card = (name, more = {}) => { const c = library.find((x) => x.name === name); assert.ok(c, name); return { ...c, user: 'yugi', uid: name.slice(0, 4), ...more }; };
const empty = () => ({ exists: false });
const board = (more = {}) => ({ lifePoints: 8000, hand: [], graveyard: [], banishedZone: [], deckCount: 20, extraDeckCount: 0, m1: Array.from({ length: 7 }, empty), st: Array.from({ length: 7 }, empty), ...more });
const row = (...cards) => { const r = Array.from({ length: 7 }, empty); cards.forEach((c, i) => { r[i + 1] = { ...c, exists: true }; }); return r; };
const room = (mine, theirs = board(), more = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard: mine, guestBoard: theirs, duel: { turn: 3, turnPlayer: 'yugi', phase: 'main1', ...more } });
const offered = (was, now, name) => findTriggers(was, now, { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === name);
const dead = (c, more = {}) => ({ ...c, exists: false, set: false, destroyedTurn: 3, left: { turn: 3, from: 'field', to: 'graveyard', side: 'hostBoard', faceUp: true }, ...more });
const on = (c, host) => ({ ...c, equippedTo: { id: host.id, uid: host.uid, board: 'hostBoard', index: 1 } });
const change = (c, step) => { const at = { side: 'mine', zone: 'monsters', index: 1, card: c }; const r = applyStep({ mine: board({ m1: row(c) }), theirs: board(), step, picks: [at], me: 'yugi', opponent: 'kaiba', turn: 3, self: at }); return r.mine.m1[1].card || r.mine.m1[1]; };
const effects = (name) => parseActions(card(name)).effects;

test('Inzektor Earwig helps the monster it was equipped to', { skip }, () => {
  const k = card('Kuriboh'), w = card('Inzektor Earwig');
  const [t] = offered(room(board({ m1: row(k), st: row(on(w, k)) })), room(board({ m1: row(k), graveyard: [dead(w)] })), 'Inzektor Earwig');
  assert.deepEqual([t.self.battled.side, t.self.battled.zone, t.self.battled.index], ['mine', 'monsters', 1]);
});

test('Vylon Vanguard and Vylon Soldier need an Equip Card', { skip }, () => {
  const v = card('Vylon Vanguard'), axe = card('Axe of Despair');
  const gone = { ...dead(v), sentBy: { turn: 3, user: 'kaiba', name: 'Raigeki' } };
  assert.equal(offered(room(board({ m1: row(v) })), room(board({ graveyard: [gone] })), v.name).length, 0);
  assert.equal(offered(room(board({ m1: row(v), st: row(on(axe, v)) })), room(board({ graveyard: [gone, dead(axe)] })), v.name).length, 1);
  const s = card('Vylon Soldier', { exists: true }), e = effects('Vylon Soldier')[0];
  assert.ok(ownNeedsProblem(e, board(), s, { turn: 3 }, board()));
  assert.equal(ownNeedsProblem(e, board({ st: row(on(axe, s)) }), s, { turn: 3 }, board()), null);
});

test('Thestalos discards when it is Tribute Summoned, and only then', { skip }, () => {
  const t = card('Thestalos the Firestorm Monarch', { summonedTurn: 3 }), k = card('Kuriboh');
  assert.equal(offered(room(board({ m1: row(k), hand: [t] })), room(board({ m1: row({ ...t, tributeSummoned: true, tributes: [{ name: k.name, id: k.id }] }), graveyard: [dead(k)] })), t.name).length, 1);
  assert.equal(offered(room(board({ hand: [t] })), room(board({ m1: row({ ...t, specialSummoned: true }) })), t.name).length, 0);
});

test('a Flip Summon changes a battle position (Madolche Chickolates)', { skip }, () => {
  const c = card('Madolche Chickolates');
  assert.equal(offered(room(board({ m1: row({ ...c, set: true, defensePosition: true, setTurn: 1 }) })), room(board({ m1: row({ ...c, flipSummoned: 3 }) })), c.name).length, 1);
});

test('Aegis of Gaia hurts when it was face-up, back in the Deck too', { skip }, () => {
  const a = card('Aegis of Gaia');
  const gone = (set, now) => offered(room(board({ st: row({ ...a, set, setTurn: 1 }) })), room(board(now)), a.name).length;
  assert.deepEqual([gone(true, { graveyard: [dead(a)] }), gone(false, { graveyard: [dead(a)] }), gone(false, { deckCount: 21 })], [0, 1, 1]);
});

test('Sylvan Sagequoia is not offered in the Damage Step', { skip }, () => {
  const s = card('Sylvan Sagequoia'), v = card('Sylvan Marshalleaf', { uid: 'leaf' }), foe = card('Blue-Eyes White Dragon', { user: 'kaiba', uid: 'f' });
  const attack = { by: 'kaiba', attackerId: foe.id, attackerUid: 'f', attackerIndex: 1, targetId: v.id, targetUid: v.uid, targetIndex: 1, at: 5 };
  const run = (more) => offered(room(board({ m1: row(v), hand: [s] }), board({ m1: row(foe) }), more), room(board({ hand: [s], graveyard: [dead(v)] }), board({ m1: row(foe) })), s.name).length;
  assert.deepEqual([run({}), run({ pendingAttack: attack })], [1, 0]);
});

test("Satellite Cannon and Ape Fighter lose only what their own effect gave", { skip }, () => {
  for (const name of ['Satellite Cannon', 'Ape Fighter']) {
    const steps = effects(name).flatMap((e) => e.steps), gain = steps.find((s) => s.atk > 0), drop = steps.find((s) => s.set);
    const c = change(card(name, { exists: true, gained: { atk: 500, def: 200 } }), gain);
    assert.equal(c.gained.atk, 500 + gain.atk, name);
    const after = change(c, drop);
    assert.deepEqual([after.gained.atk, after.gained.def, after.ownGain], [500, 200, undefined], name);
  }
});

test('Omega Goggles stops its monster only in a turn it is used; flips it silences; targets', { skip }, () => {
  const k = card('Kuriboh');
  assert.equal(equipStopsAttack(k, [board({ st: row(on(card('Omega Goggles'), k)) }), board()]), null);
  for (const name of ['Tin Archduke', 'Ally of Justice Searcher']) assert.ok(effects(name)[0].steps.find((s) => s.do === 'position').noFlip, name);
  for (const name of ['Neo Flamvell Shaman', 'Genex Ally Chemistrer']) assert.ok(effects(name)[0].steps.some((s) => s.pick && s.pick.target), name);
  assert.deepEqual(effects('Phantom Dragon').map((e) => [e.from ? e.from[0] : null, e.steps[0].do]), [['hand', 'move'], ['monsters', 'blockZones']]);
});

test('Vampire Kingdom: 500 more ATK for Zombies, in damage calculation only', { skip }, () => {
  const z = card('Vampire Lord', { exists: true }), foe = card('Blue-Eyes White Dragon', { user: 'kaiba', uid: 'f' });
  const r = room(board({ m1: row(z), st: row(card('Vampire Kingdom')) }), board({ m1: row(foe) }));
  const { attacker, target } = battleStats(r, { attackerBoard: 'hostBoard', attackerIndex: 1, defenderBoard: 'guestBoard', targetIndex: 1 });
  assert.deepEqual([attacker.atk, target.atk], [Number(z.atk) + 500, Number(foe.atk)]);
  assert.ok(!effects('Vampire Kingdom').some((e) => e.steps.some((s) => s.do === 'stats')));
});

test('the cost of Armed Changer and Mark of the Rose is paid before they are equipped', { skip }, () => {
  for (const [name, from, filter] of [['Armed Changer', 'hand', { sub: 'Equip' }], ['Mark of the Rose', 'graveyard', { race: 'Plant' }]]) {
    const [pay, equip] = effects(name).find((e) => e.steps.some((x) => x.do === 'equipSelf')).steps;
    assert.ok(pay.cost && pay.pick.from[0] === from && Object.entries(filter).every(([k, v]) => pay.pick.filter[k] === v), name);
    assert.equal(equip.do, 'equipSelf', name);
  }
});

test('Marina waits for 1 Plant and nothing else; Goblin Fan silences a Flip Summon', { skip }, () => {
  const ma = card('Marina, Princess of Sunflowers'), p = card('Lonefire Blossom'), other = card('Messenger of Peace');
  const was = (more) => room(board({ m1: row(ma, p), ...more })), now = (...gone) => room(board({ m1: row(ma), graveyard: gone }));
  assert.equal(offered(was({}), now(dead(p)), ma.name).length, 1);
  assert.equal(offered(was({ st: row(other) }), now(dead(p), dead(other)), ma.name).length, 0);
  const bug = card('Man-Eater Bug'), flip = (st) => offered(room(board({ m1: row({ ...bug, set: true, defensePosition: true, setTurn: 1 }) }), board({ st })), room(board({ m1: row({ ...bug, flipSummoned: 3 }) }), board({ st })), bug.name).length;
  assert.deepEqual([flip(row()), flip(row(card('Goblin Fan', { user: 'kaiba' })))], [1, 0]);
});

test("Blazing Hiita's monster goes when the other player takes Hiita", { skip }, () => {
  const h = card('Blazing Hiita'), m = card('Solar Flare Dragon', { tiedTo: { id: h.id, to: 'destroy' }, summonedTurn: 2, specialSummoned: true });
  const was = room(board({ m1: row(h, m) })), keep = applyTopRules(was, room(board({ m1: row(h, m) })), 'yugi');
  assert.ok(keep.hostBoard.m1[2].exists);
  const taken = applyTopRules(was, room(board({ m1: [empty(), empty(), { ...m, exists: true }, empty(), empty(), empty(), empty()] }), board({ m1: row({ ...h, controlTaken: true }) })), 'kaiba');
  assert.deepEqual([!!taken.hostBoard.m1[2].exists, taken.hostBoard.graveyard.map((c) => c.name)], [false, [m.name]]);
});
