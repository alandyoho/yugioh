// Batch 67 and the shared rules with it.
import test from 'node:test';
import assert from 'node:assert/strict';

import { findActivationResponses } from '../shared/activation-responses.js';
import { applyRestrictions } from '../shared/restrictions.js';
import { damageStepOptions } from '../shared/battle-tricks.js';
import { applyLocks, lockedOut } from '../shared/lockdown.js';
import { equipSubstitute } from '../shared/substitutes.js';
import { applyBanishOnLeaveRule } from '../src/rules.js';
import { applyTopRules, topLockProblems } from '../shared/top-rules.js';
import { lockProblems } from '../shared/turn-locks.js';
import { handLimit } from '../shared/simple-rules.js';
import { drawChoices } from '../shared/normal-draw.js';
import { ritualPay } from '../shared/rituals.js';
import { bonusNormalFits } from '../shared/special-flips.js';
import { tossFor, parseActions, withCount } from '../shared/card-actions.js';

let id = 15950;
const card = (name, more = {}) => ({ id: ++id, uid: `f${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const foe = (more) => card('Foe', { user: 'kaiba', ...more });
const spell = (name, race = 'Continuous', more = {}) => card(name, { type: 'Spell Card', frameType: 'spell', race, ...more });
const trap = (name, more = {}) => card(name, { type: 'Trap Card', frameType: 'trap', race: 'Normal', ...more });
const on = (m, index = 1, side = 'hostBoard') => ({ equippedTo: { id: m.id, uid: m.uid, index, board: side } });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const at = (b, i, row = 'm1') => { const s = b[row][i]; return s.card || s; };
// eslint-disable-next-line no-unused-vars
const negated = (r, i = 1, side = 'guestBoard') => at(applyLocks(r)[side], i).negated;
const attack = (a, t) => ({ phase: 'battle', pendingAttack: { by: 'yugi', attackerId: a.id, attackerUid: a.uid, attackerIndex: 1, targetId: t.id, targetUid: t.uid, targetIndex: 1 } });
const steps = (c) => parseActions(c).effects[0].steps;

const fight = (attacker, target, mine = {}, theirs = {}, result = {}) => applyRestrictions({ damageToDefender: 0, damageToAttacker: 0, targetDestroyed: false, attackerDestroyed: false, notes: [], ...result }, attacker, target,
  { attackerBoard: board({ m: [attacker], ...mine }), defenderBoard: board({ m: [target], ...theirs }), turn: 3 });

test('Core Blaster destroys a LIGHT or DARK monster before damage, attacking or attacked', () => {
  const k = card("Koa'ki Meiru Rooklord"), light = foe({ attribute: 'LIGHT', atk: 3000 }), earth = foe({ attribute: 'EARTH', atk: 3000 });
  const eq = (m, side) => spell('Core Blaster', 'Equip', on(m, 1, side));
  assert.equal(fight(k, light, { s: [eq(k)] }, {}, { attackerDestroyed: true, damageToAttacker: 1500 }).targetDestroyed, true);
  assert.equal(fight(k, light, { s: [eq(k)] }, {}, { attackerDestroyed: true, damageToAttacker: 1500 }).damageToAttacker, 0);
  assert.equal(fight(k, earth, { s: [eq(k)] }, {}, { attackerDestroyed: true, damageToAttacker: 1500 }).targetDestroyed, false);
  assert.equal(fight(light, k, {}, { s: [eq(k, 'guestBoard')] }, { targetDestroyed: true }).attackerDestroyed, true);
  assert.equal(fight(k, light, {}, {}, { attackerDestroyed: true }).targetDestroyed, false, 'without it');
});
test('Bubble Blaster: no damage to its controller, and it goes in place of the monster', () => {
  const b = card('Elemental HERO Bubbleman', { atk: 800 });
  const e = spell('Bubble Blaster', 'Equip', { ...on(b), desc: 'You can only equip this card to "Elemental Hero Bubbleman". Increase the ATK of the equipped monster by 800 points. If the equipped monster would be destroyed as a result of battle, destroy this card instead, and make the Battle Damage to the controller of the equipped monster 0.' });
  const r = fight(b, foe({ atk: 3000 }), { s: [e] }, {}, { attackerDestroyed: true, damageToAttacker: 1400 });
  assert.equal(r.damageToAttacker, 0);
  assert.equal(fight(b, foe({ atk: 3000 }), {}, {}, { attackerDestroyed: true, damageToAttacker: 1400 }).damageToAttacker, 1400);
  assert.deepEqual(equipSubstitute(e), { battle: true, effect: false });
});
test('Laval Dual Slasher: piercing with 3 "Laval" monsters in the graveyard, a second attack with 2', () => {
  const d = card('Laval Dual Slasher', { atk: 2400, type: 'Synchro Monster', frameType: 'synchro' }), wall = foe({ defensePosition: true, def: 1000 });
  const gy = (n) => Array.from({ length: n }, () => card('Laval Volcano Handmaiden', { exists: false }));
  assert.equal(fight(d, wall, { graveyard: gy(3) }, {}, { defending: true, targetDestroyed: true }).damageToDefender, 1400);
  assert.equal(fight(d, wall, { graveyard: gy(2) }, {}, { defending: true, targetDestroyed: true }).damageToDefender, 0);
  const lib = card('Laval Dual Slasher', { type: 'Synchro Monster', frameType: 'synchro', desc: '1 Tuner + 1 or more non-Tuner FIRE monsters\nThis card gains effects based on the number of "Laval" monsters in your Graveyard:\n● 2+: Once per turn, if this card attacks a Defense Position monster, it can attack once again in a row.\n● 3+: If this card attacks a Defense Position monster, inflict piercing Battle Damage to your opponent.' });
  const options = (n) => damageStepOptions(room(board({ m: [lib], graveyard: gy(n) }), board({ m: [wall] }), { ...attack(lib, wall), pendingAttack: { ...attack(lib, wall).pendingAttack, status: 'damageStep', attackerBoard: 'hostBoard' } }), 'attacker').length;
  assert.equal(options(2), 1);
  assert.equal(options(1), 0);
});
test('Talisman of Trap Sealing: needs Sealmaster Meisei on your side, stops Traps, and goes with it', () => {
  const desc = 'You can only activate this card while there is a face-up "Sealmaster Meisei" on your side of the field. While this card is face-up on the field, Trap Cards cannot be activated and the effects of face-up Trap Cards on the field are negated. When "Sealmaster Meisei" is removed from the field, destroy this card.';
  const t = spell('Talisman of Trap Sealing', 'Continuous', { desc }), m = card('Sealmaster Meisei', { type: 'Normal Monster', frameType: 'normal' });
  const r = room(board({ m: [m], s: [t] }), board({ s: [trap('Call of the Haunted', { race: 'Continuous', user: 'kaiba' })] }));
  assert.match(lockedOut(r, trap('Mirror Force', { user: 'kaiba' })) || '', /Talisman/);
  assert.equal(at(applyLocks(r).guestBoard, 1, 'st').negated, t.name);
  const using = (b, g) => topLockProblems(room(b, g), 'yugi', { kind: 'activate', card: { ...t, exists: false } }).filter((p) => /Meisei/.test(p)).length;
  assert.equal(using(board({ m: [m] }), board()), 0);
  assert.equal(using(board(), board({ m: [m] })), 1, "not the opponent's");
  assert.equal(at(applyTopRules(r, { ...r, hostBoard: { ...r.hostBoard, m1: board().m1 } }, 'yugi').hostBoard, 1, 'st').exists, false);
  assert.equal(at(applyTopRules(r, r, 'yugi').hostBoard, 1, 'st').exists, true);
});
test('Number 16: Shock Master locks both players', () => {
  const lock = (kind) => ({ locks: [{ by: 'yugi', both: true, turn: 3, kind, source: 'Number 16: Shock Master' }] });
  for (const user of ['yugi', 'kaiba']) {
    assert.equal(lockProblems(room(board(), board(), lock('noSpells')), user, { kind: 'activate', card: spell('Raigeki', 'Normal') }).length, 1);
    assert.equal(lockProblems(room(board(), board(), lock('noMonsterEffects')), user, { kind: 'activate', card: card('Kycoo'), effect: { steps: [], from: ['monsters'] } }).length, 1);
    assert.equal(lockProblems(room(board(), board(), lock('noSpells')), user, { kind: 'activate', card: trap('Mirror Force') }).length, 0);
  }
});
test('Dice and coins: three rolls added up; the number of heads picks the step', () => {
  assert.equal(tossFor({ do: 'die', rolls: 3, unless: [] }, () => 0.99).count, 18);
  assert.equal(tossFor({ do: 'coin', times: 3, atLeast: 0, faces: true }, () => 0.9).faces, 0);
  assert.equal(tossFor({ do: 'coin', times: 3, atLeast: 0, faces: true }, () => 0.1).faces, 3);
  assert.equal(tossFor({ do: 'coin', times: 1, atLeast: 1 }, () => 0.1).faces, undefined);
});
test('Lightray Gearfried negates only with a Warrior to banish and nothing but Warriors', () => {
  const g = card('Lightray Gearfried'), w = card('Dead Warrior', { exists: false });
  const pending = { by: 'kaiba', board: 'guestBoard', kind: 'spell', name: 'Raigeki', id: 5, at: 1, turn: 3 };
  const offered = (m, graveyard) => { const b = board({ m, graveyard }); return findActivationResponses({ board: b, duel: { turn: 3, phase: 'main1', turnPlayer: 'kaiba' }, pending, room: room(b, board()) }).filter((o) => o.card.name === g.name).length; };
  assert.equal(offered([g], [w]), 1);
  assert.equal(offered([g], [card('Dead Dragon', { exists: false, race: 'Dragon' })]), 0);
  assert.equal(offered([g, card('Ally', { race: 'Dragon' })], [w]), 0);
});
test('Dark Highlander: only monsters with an Equip Card, then only the cards on that one', () => {
  const h = card('Dark Highlander', { type: 'Synchro Monster', frameType: 'synchro', race: 'Fiend', desc: '1 Fiend-Type Tuner + 1 or more non-Tuner Fiend-Type monsters\nNeither player can Synchro Summon. Once per turn: You can target 1 monster your opponent controls that is equipped with an Equip Card; destroy all Equip Cards equipped to that monster, and if you do, inflict 400 damage to your opponent for each card destroyed.' });
  const a = foe({ name: 'A' }), b = foe({ name: 'B' }), axe = spell('Axe of Despair', 'Equip', { ...on(b, 2, 'guestBoard') });
  const mine = board({ m: [h] }), theirs = board({ m: [a, b], s: [axe] }), st = steps(h);
  assert.deepEqual(withCount(st[0], mine, [], 0, null, { theirs, self: { zone: 'monsters', index: 1, side: 'mine', card: h } }).pick.filter.places, ['theirs:2']);
  const last = withCount(st[1], mine, [{ card: b, side: 'theirs', zone: 'monsters', index: 2 }], 1, null, { theirs, self: { zone: 'monsters', index: 1, side: 'mine', card: h } });
  assert.equal(last.pick.filter.equippedToId.uid, b.uid);
});
test('Lady of the Lake is banished once used for a Synchro Summon, and only then', () => {
  const l = card('Lady of the Lake', { type: 'Tuner Monster', desc: 'If this card is used for a Synchro Summon, banish it.' });
  const go = (more) => applyBanishOnLeaveRule(room(board({ m: [l] }), board()), room(board({ graveyard: [{ ...l, exists: false, ...more }] }), board())).hostBoard;
  assert.equal((go({ usedAsMaterial: 'synchro' }).banishedZone || []).length, 1);
  assert.equal(go({}).graveyard.length, 1);
});
test('Portable Battery Pack goes when neither of its monsters is left', () => {
  const p = trap('Portable Battery Pack', { race: 'Continuous' }), tied = (n) => card(n, { tiedTo: { id: p.id, uid: p.uid, to: 'destroy' } });
  const a = tied('Batteryman AA'), b = tied('Batteryman C');
  const next = (m) => at(applyTopRules(room(board({ m: [a, b], s: [p] }), board()), room(board({ m, s: [p] }), board()), 'yugi').hostBoard, 1, 'st').exists;
  assert.equal(next([a]), true);
  assert.equal(next([]), false);
});
test('Hand size, two draws, the Ritual cost and an extra Normal Monster', () => {
  const duel = { turn: 9, locks: [{ by: 'yugi', turn: 1002, kind: 'handOfSeven' }] };
  assert.equal(handLimit(board(), board(), 6, duel, 'yugi'), 7);
  assert.equal(handLimit(board(), board(), 6, duel, 'kaiba'), 6);
  const l = () => spell('Mystical Cards of Light');
  assert.equal(drawChoices(board({ s: [l()] })).length, 0);
  assert.deepEqual(drawChoices(board({ s: [l(), l()] })).map((c) => c.kind), ['two']);
  assert.equal(ritualPay({ name: 'Gishki Photomirror' }, card('Evigishki Soul Ogre', { level: 8 })), 4000);
  assert.equal(ritualPay({ name: 'Gishki Aquamirror' }, card('Evigishki Soul Ogre', { level: 8 })), 0);
  assert.equal(bonusNormalFits({ name: '', normal: true }, card('Luster Dragon', { type: 'Normal Monster' })), true);
  assert.equal(bonusNormalFits({ name: '', normal: true }, card('Kycoo')), false);
});
