import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RESPONSES, findResponses, applyResponse, applyModifiers, describeResponse } from '../shared/attack-responses.js';
import { applyDuelRules } from '../src/duel.js';

const empty = () => ({ card: { defenseMode: false, exists: false } });
const row = () => Array.from({ length: 7 }, empty);
const board = () => ({ lifePoints: 8000, m1: row(), st: row(), graveyard: [], banishedZone: [], hand: [] });
let nextId = 1;
const card = (name, extra = {}) => ({ id: nextId++, name, type: 'Effect Monster', desc: '', exists: true, set: false, defensePosition: false, ...extra });
const trap = (name, extra = {}) => card(name, { type: 'Trap Card', race: 'Normal', set: true, desc: "When an opponent's monster declares an attack: do something.", ...extra });

function scene() {
  const atk = board(); const def = board();
  atk.m1[1] = card('Battle Ox', { atk: 1700, def: 1000, user: 'yugi' });
  atk.m1[2] = card('Luster Dragon', { atk: 1900, def: 1600, user: 'yugi' });
  atk.m1[3] = card('Giant Soldier of Stone', { atk: 1300, def: 2000, defensePosition: true, user: 'yugi' });
  def.m1[1] = card('Mystical Elf', { atk: 800, def: 2000, user: 'kaiba' });
  const pending = { by: 'yugi', attackerIndex: 2, attackerId: atk.m1[2].id, attackerName: 'Luster Dragon', attackerAtk: 1900, targetIndex: 1, targetId: def.m1[1].id };
  return { atk, def, pending };
}
const use = (option, { atk, def, pending }) => applyResponse({ option, defender: def, attacker: atk, pending, defenderName: 'kaiba', attackerName: 'yugi', turn: 4 });

test('every automated card has a description', () => {
  for (const [name, entry] of Object.entries(RESPONSES)) assert.ok(describeResponse(entry).length > 5, name);
});

test('finds set traps, hand, graveyard and field cards, automated ones first', () => {
  const s = scene();
  s.def.st[1] = trap('Dust Tornado', { desc: 'Target 1 Spell/Trap your opponent controls; destroy it.' });
  s.def.st[2] = trap('Mirror Force', { user: 'kaiba' });
  s.def.st[3] = trap('Sakuretsu Armor', { setTurn: 4, user: 'kaiba' }); // set this turn
  s.def.hand = [card('Kuriboh', { desc: 'discard this card; you take no battle damage from that battle.' }), card('Swift Scarecrow'), card('Dark Magician', { type: 'Normal Monster' })];
  s.def.graveyard = [card('Necro Gardna', { exists: false })];
  const found = findResponses({ board: s.def, duel: { turn: 4 }, pending: s.pending });
  const names = found.map((o) => o.card.name);
  assert.deepEqual(names.slice(0, 3).sort(), ['Kuriboh', 'Mirror Force', 'Necro Gardna']);
  assert.ok(names.includes('Dust Tornado'));
  assert.ok(!names.includes('Sakuretsu Armor'), 'set this turn');
  assert.ok(!names.includes('Swift Scarecrow'), 'direct attacks only');
  assert.ok(!names.includes('Dark Magician'));
  const direct = findResponses({ board: s.def, duel: { turn: 4 }, pending: { ...s.pending, targetIndex: null } });
  assert.ok(direct.some((o) => o.card.name === 'Swift Scarecrow'));
});

test('Mirror Force destroys the attack position monsters and goes to the graveyard', () => {
  const s = scene();
  s.def.st[2] = trap('Mirror Force', { user: 'kaiba' });
  const [option] = findResponses({ board: s.def, duel: { turn: 4 }, pending: s.pending });
  const r = use(option, s);
  assert.equal(r.attackerGone, true);
  assert.deepEqual([1, 2, 3].map((i) => r.attacker.m1[i].exists || false), [false, false, true]);
  assert.deepEqual(r.attacker.graveyard.map((c) => c.name), ['Battle Ox', 'Luster Dragon']);
  assert.ok(!r.defender.st[2].exists);
  assert.deepEqual(r.defender.graveyard.map((c) => c.name), ['Mirror Force']);
});

test('Magic Cylinder, Draining Shield, Dimensional Prison and Scrap-Iron Scarecrow', () => {
  for (const [name, check] of [
    ['Magic Cylinder', (r) => { assert.equal(r.attacker.lifePoints, 6100); assert.equal(r.stop, true); }],
    ['Draining Shield', (r) => { assert.equal(r.defender.lifePoints, 9900); assert.equal(r.stop, true); }],
    ['Dimensional Prison', (r) => { assert.equal(r.attacker.banishedZone[0].name, 'Luster Dragon'); assert.equal(r.attackerGone, true); }],
    ['Scrap-Iron Scarecrow', (r) => { assert.equal(r.defender.st[1].set, true); assert.equal(r.defender.st[1].setTurn, 4); assert.equal(r.stop, true); }],
    ['Compulsory Evacuation Device', (r) => { assert.equal(r.attacker.hand[0].name, 'Luster Dragon'); }],
    ['Widespread Ruin', (r) => { assert.ok(!r.attacker.m1[2].exists); assert.equal(r.attacker.m1[1].exists, true); }],
  ]) {
    const s = scene();
    s.def.st[1] = trap(name, { user: 'kaiba' });
    const option = findResponses({ board: s.def, duel: { turn: 5 }, pending: s.pending }).find((o) => o.card.name === name);
    check(use(option, s));
  }
});

test('Kuriboh and Waboku change how the battle resolves', () => {
  const s = scene();
  s.def.hand = [card('Kuriboh', { user: 'kaiba' })];
  const r = use(findResponses({ board: s.def, duel: { turn: 4 }, pending: s.pending })[0], s);
  assert.equal(r.defender.hand.length, 0);
  assert.equal(r.defender.graveyard[0].name, 'Kuriboh');
  assert.equal(r.stop, false);
  const battle = { targetDestroyed: true, damageToDefender: 1100, damageToAttacker: 0 };
  assert.deepEqual(applyModifiers(battle, r.modifiers), { ...battle, damageToDefender: 0, gainToDefender: 0 });
  assert.deepEqual(applyModifiers(battle, RESPONSES.Waboku.modifiers), { ...battle, targetDestroyed: false, damageToDefender: 0, gainToDefender: 0 });
  assert.equal(applyModifiers({ damageToDefender: 2500 }, { nutrientZ: true }).gainToDefender, 4000);
});

test('an unlisted set card is just flipped face-up for the player to resolve', () => {
  const s = scene();
  s.def.st[1] = trap('Dust Tornado');
  const option = findResponses({ board: s.def, duel: { turn: 4 }, pending: s.pending })[0];
  assert.equal(option.entry, null);
  const r = use(option, s);
  assert.equal(r.defender.st[1].set, false);
  assert.equal(r.defender.st[1].exists, true);
  assert.equal(r.stop, false);
});

test('a card used from the hand is logged, and events can come in a list', () => {
  const start = applyDuelRules({ host: 'yugi', opponent: '' }, { host: 'yugi', opponent: 'kaiba', hostBoard: board(), guestBoard: board() }, { now: 1, random: () => 0.1 });
  const next = structuredClone(start);
  next.duel.event = [{ by: 'kaiba', kind: 'usedCard', name: 'Swift Scarecrow', from: 'hand' }, { by: 'kaiba', kind: 'stopped' }];
  const room = applyDuelRules(start, next, { now: 2 });
  const texts = room.duel.log.map((l) => l.text);
  assert.ok(texts.includes('kaiba used Swift Scarecrow from their hand.'));
  assert.ok(texts.includes('kaiba stopped the attack.'));
  const again = structuredClone(room);
  again.duel.event = { by: 'kaiba', kind: 'usedCard', name: 'Mirror Force', from: 'st' };
  assert.ok(applyDuelRules(room, again, { now: 3 }).duel.log.some((l) => l.text === 'kaiba activated Mirror Force.'));
});

test("Tyrant's Temper keeps its owner's monsters safe from Mirror Force", () => {
  const s = scene();
  s.def.st[2] = trap('Mirror Force', { user: 'kaiba' });
  s.atk.st[1] = card("Tyrant's Temper", { type: 'Trap Card', race: 'Continuous', user: 'yugi', desc: 'Tribute 1 monster to activate this card. All face-up monsters on the field that you own are unaffected by other Trap Cards.' });
  const [option] = findResponses({ board: s.def, duel: { turn: 4 }, pending: s.pending });
  const r = use(option, s);
  assert.equal(r.attackerGone, false);
  assert.deepEqual([1, 2, 3].map((i) => r.attacker.m1[i].exists || false), [true, true, true]);
  assert.deepEqual(r.defender.graveyard.map((c) => c.name), ['Mirror Force'], 'Mirror Force is still used up');
});
