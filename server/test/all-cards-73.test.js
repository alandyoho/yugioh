import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseActions, applyStep, candidates as listed, withCount } from '../shared/card-actions.js';
import { findResponses, tradeForAttack, battleModWrite, applyModifiers } from '../shared/attack-responses.js';
import { followUpEffect } from '../shared/activation-responses.js';
import { materialBlock } from '../shared/restrictions.js';
import { findTriggers } from '../shared/triggers.js';
import { applyRoomRules } from '../src/rules.js';
let id = 72950;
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
const attack = (attacker, target, more = {}) => ({ by: 'kaiba', attackerIndex: 1, attackerId: attacker.id, attackerUid: attacker.uid, attackerName: attacker.name, status: 'responding', targetIndex: target ? 1 : null, targetId: target ? target.id : null, targetName: target ? target.name : null, ...more });

test('Magical Arm Shield: the other monster comes over, is attacked instead, and goes back after the Battle Phase', () => {
  const striker = K('Striker'), taken = K('Taken'), own = card('Own');
  const mine = board({ m: [own] }), theirs = board({ m: [striker, taken] }), pending = attack(striker, own);
  const at = theirs.m1.findIndex((c) => c && c.name === 'Taken');
  const r = tradeForAttack({ mine, theirs, pending, how: 'take', picked: { index: at, card: taken }, ...ctx });
  assert.deepEqual([N(r.mine).sort(), N(r.theirs)], [['Own', 'Taken'], ['Striker']]);
  assert.equal(r.mine.m1[r.pending.targetIndex].name, 'Taken');
  assert.deepEqual([r.pending.targetId, r.pending.attackerId, r.pending.targetUid], [taken.id, striker.id, undefined]);
  assert.match(tradeForAttack({ mine, theirs, pending, how: 'take', picked: { index: 1, card: striker }, ...ctx }).problem, /no longer/);
  const full = board({ m: [1, 2, 3, 4, 5].map((i) => card(`F${i}`)) });
  assert.match(tradeForAttack({ mine: full, theirs, pending, how: 'take', picked: { index: at, card: taken }, ...ctx }).problem, /no free/);
  const during = room(r.mine, r.theirs, { phase: 'battle', turnPlayer: 'kaiba' }), after = structuredClone(during); after.duel.phase = 'main2';
  const back = applyRoomRules(during, after, { by: 'kaiba', writer: 'kaiba' });
  assert.deepEqual([N(back.hostBoard), N(back.guestBoard).sort()], [['Own'], ['Striker', 'Taken']]);
  const home = M(back.guestBoard).find((c) => c.name === 'Taken');
  assert.deepEqual([home.controlTaken, home.controlUntilBattle, home.controlUntil], [undefined, undefined, undefined]);
});

test('Mirror Gate: the two battling monsters change sides until the End Phase', () => {
  const striker = K('Striker', { atk: 2500 }), hero = card('Elemental HERO Avian', { atk: 1000 });
  const r = tradeForAttack({ mine: board({ m: [hero] }), theirs: board({ m: [striker] }), pending: attack(striker, hero), how: 'swap', ...ctx });
  assert.deepEqual([N(r.mine), N(r.theirs)], [['Striker'], ['Elemental HERO Avian']]);
  assert.deepEqual([r.pending.by, r.pending.attackerName, r.pending.targetName, r.pending.attackerAtk], ['kaiba', 'Elemental HERO Avian', 'Striker', 1000]);
  const before = room(r.mine, r.theirs, { phase: 'main2', turnPlayer: 'kaiba' }), end = structuredClone(before); end.duel.phase = 'end';
  const next = applyRoomRules(before, end, { by: 'kaiba', writer: 'kaiba' }), later = structuredClone(next); Object.assign(later.duel, { turn: 4, phase: 'draw', turnPlayer: 'yugi' });
  const back = applyRoomRules(next, later, { by: 'kaiba', writer: 'kaiba' });
  assert.deepEqual([N(back.hostBoard), N(back.guestBoard)], [['Elemental HERO Avian'], ['Striker']]);
});

const traps = (name, target, more = {}) => {
  const trap = real(name, { set: true, setTurn: 1 }), striker = K('Striker', { level: 5 }), mine = board({ m: target ? [target] : [], s: [trap], ...more }), theirs = board({ m: [striker, K('Other')] });
  const r = room(mine, theirs, { phase: 'battle', turnPlayer: 'kaiba' });
  return findResponses({ board: mine, duel: r.duel, pending: attack(striker, target, { status: 'declared' }), me: 'yugi' }).filter((o) => o.card.name === name).length;
};
test('The attack Traps are offered for the right attacks only', () => {
  const hero = card('Elemental HERO Avian'), other = card('Other'), synchro = card('S', { exists: false, type: 'Synchro Monster', frameType: 'synchro', level: 5 });
  assert.deepEqual([traps('Mirror Gate', hero), traps('Mirror Gate', other)], [1, 0]);
  assert.deepEqual([traps('Magical Arm Shield', other), traps('Magical Arm Shield', null)], [1, 0]);
  assert.deepEqual([traps('Reanimation Wave', null, { gy: [synchro] }), traps('Reanimation Wave', other, { gy: [synchro] })], [1, 0]);
});

test('Reanimation Wave: the Level limit, half the damage, and the chosen monster afterwards', () => {
  const s5 = card('S5', { exists: false, type: 'Synchro Monster', frameType: 'synchro', level: 5 }), s8 = card('S8', { exists: false, type: 'Synchro Monster', frameType: 'synchro', level: 8 });
  const striker = K('Striker', { level: 5 }), mine = board(); mine.graveyard = [s5, s8];
  const self = { side: 'mine', zone: 'spelltraps', index: 1, attacker: { side: 'theirs', zone: 'monsters', index: 1, id: striker.id, uid: striker.uid } };
  const steps = parseActions(real('Reanimation Wave')).effects[0].steps;
  assert.deepEqual(candidates({ mine, theirs: board({ m: [striker] }), step: steps[0], self }).map((o) => o.card.name), ['S5']);
  const w = battleModWrite({ pendingAttack: attack(striker, null) }, 'half', 'yugi', { afterBattle: { name: 'Reanimation Wave', chosen: [s5.uid || s5.id] } })['duel.pendingAttack.modifiers'];
  assert.equal(w.halfDefender, true);
  assert.equal(applyModifiers({ damageToDefender: 2501, damageToAttacker: 0 }, w).damageToDefender, 1250);
  const then = followUpEffect({ ...w.afterBattle, afterBattle: true }, real('Reanimation Wave'));
  assert.deepEqual(candidates({ mine, theirs: board(), step: then.steps[0] }).map((o) => o.card.name), ['S5']);
});

test('Attack of the Cornered Rat: a Level 3 or lower Normal Monster, and only ATK', () => {
  const e = read('Attack of the Cornered Rat');
  assert.deepEqual([e.trigger, e.dcMatch, e.steps[0].mostAtk, e.steps[1].def], ['damageCalc', { kind: 'monster', frame: 'normal', levelMax: 3 }, true, 0]);
});

const worn = (union, host, at) => ({ ...union, unionEquip: true, equippedTo: { board: 'hostBoard', index: at, id: host.id, ...(host.uid ? { uid: host.uid } : {}) } });
test('Formation Union equips and unequips; Combination Attack frees the Union and lets its host attack again', () => {
  const [equip, unequip] = parseActions(real('Formation Union')).effects, x = real('X-Head Cannon'), y = real('Y-Dragon Head'), other = card('Other');
  const mine = board({ m: [x, y, other] }), hosts = candidates({ mine, theirs: board(), step: equip.steps[0] });
  assert.deepEqual(hosts.map((o) => o.card.name), ['X-Head Cannon']);
  const unions = candidates({ mine, theirs: board(), step: equip.steps[1], lastPicks: hosts });
  assert.deepEqual(unions.map((o) => o.card.name), ['Y-Dragon Head']);
  const r = applyStep({ mine, theirs: board(), step: withCount(equip.steps[1], mine, hosts, 0, null, { theirs: board(), turn: 3 }), picks: unions, ...ctx });
  const on = r.mine.st.find((c) => c && c.exists);
  assert.deepEqual([on.name, on.unionEquip, on.equippedTo.id, N(r.mine).includes('Y-Dragon Head')], ['Y-Dragon Head', true, x.id, false]);
  const off = candidates({ mine: r.mine, theirs: board(), step: unequip.steps[0] }), back = applyStep({ mine: r.mine, theirs: board(), step: unequip.steps[0], picks: off, ...ctx });
  assert.deepEqual([off.length, N(back.mine).includes('Y-Dragon Head')], [1, true]);
  const again = read('Combination Attack'), host = { ...x, attackedTurn: 3 }, b = board({ m: [host, { ...other, attackedTurn: 3 }], s: [worn(y, host, 1)] });
  const fighters = candidates({ mine: b, theirs: board(), step: again.steps[0] });
  assert.deepEqual(fighters.map((o) => o.card.name), ['X-Head Cannon']);
  const one = applyStep({ mine: b, theirs: board(), step: again.steps[0], picks: fighters, ...ctx }), union = candidates({ mine: one.mine, theirs: board(), step: again.steps[1], lastPicks: fighters });
  const two = applyStep({ mine: one.mine, theirs: board(), step: { ...again.steps[1], position: 'defense' }, picks: union, ...ctx });
  const m = M(two.mine);
  assert.deepEqual([m.find((c) => c.name === 'X-Head Cannon').attackTwiceTurn, m.find((c) => c.name === 'Y-Dragon Head').defensePosition], [3, true]);
});

test('Vylon Element: as many "Vylon" Tuners as the Equip Cards destroyed, only for "Vylon" Synchro Monsters', () => {
  const element = real('Vylon Element'), gear = card('Vylon Material', { type: 'Spell Card', frameType: 'spell', race: 'Equip' }), plain = card('Some Sword', { type: 'Spell Card', frameType: 'spell', race: 'Equip' });
  const at = (eq, destroyed = true) => { const before = room(board({ s: [element, eq] }), board()), after = structuredClone(before); const i = after.hostBoard.st.findIndex((c) => c && c.name === eq.name); after.hostBoard.st[i] = { card: { exists: false } }; after.hostBoard.graveyard = [{ ...eq, exists: false, ...(destroyed ? { destroyedTurn: 3 } : {}) }]; return findTriggers(before, after, { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === 'Vylon Element'); };
  assert.deepEqual([at(gear).length, at(gear, false).length, at(plain).length], [1, 0, 0]);
  const t = at(gear)[0], step = t.effect.steps[0], tuner = card('Vylon Cube', { exists: false, type: 'Tuner Monster' });
  const self = { side: 'mine', zone: 'spelltraps', index: 1, card: element, gained: [gear.uid || gear.id] };
  const mainDeck = [tuner, card('Vylon Soldier', { exists: false }), card('Junk Synchron', { exists: false, type: 'Tuner Monster' })];
  assert.deepEqual(candidates({ mine: board(), theirs: board(), mainDeck, step, self }).map((o) => o.card.name), ['Vylon Cube']);
  const r = applyStep({ mine: board(), theirs: board(), step, picks: [{ card: tuner, side: 'mine', zone: 'taken', index: -1 }], self, ...ctx }), out = M(r.mine)[0];
  assert.equal(out.onlySynchroNamed, 'Vylon');
  assert.match(materialBlock(out, 'synchro', { name: 'Stardust Dragon' }), /only be a Synchro Material for a "Vylon"/);
  assert.equal(materialBlock(out, 'synchro', { name: 'Vylon Sigma' }), null);
});
