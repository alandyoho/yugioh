// A Trap that answers an attack destroys by card effect: what protects the attacker counts, and a
// monster that stays goes on with its attack.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findResponses, applyResponse } from '../shared/attack-responses.js';
import { applyBattleSubstitutes } from '../shared/unions.js';
import { applyDuelRules } from '../src/duel.js';

const empty = () => ({ card: { defenseMode: false, exists: false } });
const row = () => Array.from({ length: 7 }, empty);
const board = () => ({ lifePoints: 8000, m1: row(), st: row(), graveyard: [], banishedZone: [], hand: [] });
let n = 1;
const card = (name, extra = {}) => ({ id: n, uid: `u${n++}`, name, type: 'Effect Monster', desc: '', exists: true, set: false, defensePosition: false, user: 'yugi', ...extra });
const LANCER = 'You can target any number of your banished Fish, Sea Serpent, and Aqua-Type monsters; equip them to this card. This effect can only be used once while this card is face-up on the field. If this face-up card on the field would be destroyed, you can destroy 1 of those cards, instead. This card gains 1000 ATK while equipped with a monster(s) by this effect.';

function scene(attacker, trap) {
  const atk = board(), def = board();
  atk.m1[5] = attacker;
  def.m1[3] = card('Ronintoadin', { atk: 100, def: 2000, defensePosition: true, user: 'kaiba' });
  def.st[2] = card(trap, { type: 'Trap Card', race: 'Normal', set: true, user: 'kaiba', desc: "When an opponent's monster declares an attack: do something." });
  const pending = { at: 7, by: 'yugi', attackerIndex: 5, attackerId: attacker.id, attackerUid: attacker.uid, attackerName: attacker.name, attackerAtk: attacker.atk, targetIndex: 3, targetId: def.m1[3].id, targetUid: def.m1[3].uid };
  return { atk, def, pending };
}
const answer = ({ atk, def, pending }) => applyResponse({ option: findResponses({ board: def, duel: { turn: 18 }, pending })[0], defender: def, attacker: atk, pending, defenderName: 'kaiba', attackerName: 'yugi', turn: 18 });
const frog = (lancer) => card('Poison Draw Frog', { equipMonster: true, equippedTo: { index: 5, id: lancer.id, uid: lancer.uid } });

test('Sea Lancer stays while its controller chooses which equipped monster goes instead (saving.test.js)', () => {
  for (const trap of ['Sakuretsu Armor', 'Mirror Force', 'Widespread Ruin']) {
    const lancer = card('Sea Lancer', { atk: 1300, def: 1000, desc: LANCER });
    const s = scene(lancer, trap);
    s.atk.st[1] = frog(lancer);
    s.atk.st[2] = frog(lancer);
    const r = answer(s);
    assert.equal(r.attackerGone, false, trap);
    assert.equal(r.stop, false, trap);
    assert.equal(r.attacker.m1[5].name, 'Sea Lancer');
    assert.ok(r.attacker.m1[5].saving);
    assert.equal(r.attacker.st.filter((c) => c.exists).length, 2, 'none has gone yet');
    assert.deepEqual(r.attacker.graveyard, []);
    assert.deepEqual(r.defender.graveyard.map((c) => c.name), [trap]);
    assert.deepEqual(r.replaced, ['Sea Lancer would be destroyed: its controller chooses what goes instead.']);
  }
});

test('with nothing equipped, Sea Lancer is destroyed and the attack ends', () => {
  const r = answer(scene(card('Sea Lancer', { atk: 1300, def: 1000, desc: LANCER }), 'Sakuretsu Armor'));
  assert.equal(r.attackerGone, true);
  assert.equal(r.attacker.graveyard[0].name, 'Sea Lancer');
  assert.equal(r.attacker.graveyard[0].destroyedTurn, 18);
  assert.deepEqual(r.replaced, []);
});

test("a monster card effects can't destroy stays and goes on attacking", () => {
  const r = answer(scene(card('Safe One', { atk: 2000, def: 0, desc: 'This card cannot be destroyed by card effects.' }), 'Sakuretsu Armor'));
  assert.equal(r.attackerGone, false);
  assert.equal(r.attacker.m1[5].name, 'Safe One');
  assert.equal(r.replaced.length, 1);
});

test('an Xyz Monster detaches instead, or takes its materials to the graveyard with it', () => {
  const mats = () => [card('A', { exists: false }), card('B', { exists: false })];
  const kept = answer(scene(card('Ark', { atk: 2100, def: 1000, xyzMaterials: mats(), desc: 'If this face-up card on the field would be destroyed, you can detach 1 Xyz Material from this card instead.' }), 'Sakuretsu Armor'));
  assert.equal(kept.attackerGone, false);
  assert.equal(kept.attacker.m1[5].xyzMaterials.length, 1);
  const gone = answer(scene(card('Plain', { atk: 2100, def: 1000, xyzMaterials: mats() }), 'Sakuretsu Armor'));
  assert.equal(gone.attackerGone, true);
  assert.deepEqual(gone.attacker.graveyard.map((c) => c.name).sort(), ['A', 'B', 'Plain']);
});

test('what only saves a monster from battle does not bring it back after Sakuretsu Armor', () => {
  const queen = card('Queen', { atk: 2000, def: 0, desc: 'If this card would be destroyed by battle, the equipped monster is destroyed instead.' });
  const s = scene(queen, 'Sakuretsu Armor');
  s.atk.st[1] = frog(queen);
  const r = answer(s);
  assert.equal(r.attackerGone, true);
  const before = { host: 'yugi', opponent: 'kaiba', hostBoard: s.atk, guestBoard: s.def, duel: { turn: 18, log: [], pendingAttack: s.pending } };
  const after = (event) => ({ ...before, hostBoard: r.attacker, guestBoard: r.defender, duel: { ...before.duel, pendingAttack: null, event } });
  assert.ok(!applyBattleSubstitutes(before, after([{ by: 'kaiba', kind: 'attackerGone' }])).hostBoard.m1[5].exists);
  assert.equal(applyBattleSubstitutes(before, after([{ by: 'kaiba', kind: 'noResponse' }])).hostBoard.m1[5].name, 'Queen', 'battle still does');
});

test('the log says what was destroyed instead', () => {
  const start = applyDuelRules({ host: 'yugi', opponent: '' }, { host: 'yugi', opponent: 'kaiba', hostBoard: board(), guestBoard: board() }, { now: 1, random: () => 0.1 });
  const next = structuredClone(start);
  next.duel.event = [{ by: 'kaiba', kind: 'spared', lines: ['Poison Draw Frog was destroyed instead of Sea Lancer.'] }];
  assert.ok(applyDuelRules(start, next, { now: 2 }).duel.log.some((l) => l.text === 'Poison Draw Frog was destroyed instead of Sea Lancer.'));
});
