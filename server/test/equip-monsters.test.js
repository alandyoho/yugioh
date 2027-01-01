import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, applyStep, candidates, parseWhich, describeStep } from '../shared/card-actions.js';
import { currentStats } from '../shared/stats.js';
import { applyBattleSubstitutes } from '../shared/unions.js';

const blank = () => ({ card: { defenseMode: false, exists: false } });
const board = () => ({ m1: [0, 1, 2, 3, 4, 5].map(blank), st: [0, 1, 2, 3, 4, 5, 6].map(blank), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, deckCount: 30 });
let nextId = 9100;
const mon = (name, race, extra = {}) => ({ name, type: 'Effect Monster', race, attribute: 'WATER', level: 4, atk: 1200, def: 1000, desc: '', id: nextId++, exists: true, user: 'ann', ...extra });
const SEA_LANCER = 'You can target any number of your banished Fish, Sea Serpent, and Aqua-Type monsters; equip them to this card. This effect can only be used once while this card is face-up on the field. If this face-up card on the field would be destroyed, you can destroy 1 of those cards, instead. This card gains 1000 ATK while equipped with a monster(s) by this effect.';

test('Type lists: "Fish, Sea Serpent, and Aqua-Type" and "Fish or Aqua" are any of them', () => {
  assert.deepEqual(parseWhich('1 Fish, Sea Serpent, and Aqua-Type monster').filter.anyOf, [{ race: 'Fish' }, { race: 'Sea Serpent' }, { race: 'Aqua' }]);
  assert.deepEqual(parseWhich('1 Fish or Aqua monster').filter.anyOf, [{ race: 'Fish' }, { race: 'Aqua' }]);
  assert.deepEqual(parseWhich('1 EARTH or Dragon monster').filter.anyOf, [{ attribute: 'EARTH' }, { race: 'Dragon' }]);
  assert.equal(parseWhich('any number Fish monsters').n, 99);
});

test('Sea Lancer equips any number of its banished Fish, Sea Serpent and Aqua monsters and gains 1000 ATK', () => {
  const lancer = mon('Sea Lancer', 'Beast-Warrior', { level: 5, atk: 1300, desc: SEA_LANCER });
  const p = parseActions(lancer);
  assert.equal(p.effects.length, 1);
  assert.equal(p.left.length, 1);
  assert.match(p.left[0], /^This card gains 1000 ATK while equipped/);
  const effect = p.effects[0];
  assert.equal(effect.whileUp, true);
  const step = effect.steps[0];
  assert.equal(step.do, 'equipTo');
  assert.equal(step.max1, false);
  assert.match(describeStep(step), /^Equip any number of Fish/);
  const mine = board(), theirs = board();
  mine.m1[2] = lancer;
  mine.banishedZone = [mon('Fish A', 'Fish'), mon('Warrior', 'Warrior'), mon('Serpent', 'Sea Serpent')];
  const self = { side: 'mine', zone: 'monsters', index: 2, id: lancer.id, card: lancer };
  const options = candidates({ mine, theirs, step, self });
  assert.deepEqual(options.map((o) => o.card.name).sort(), ['Fish A', 'Serpent']);
  const r = applyStep({ mine, theirs, step, picks: options, me: 'ann', opponent: 'bob', self, boardNames: { mine: 'hostBoard', theirs: 'guestBoard' } });
  assert.equal(r.moved, 2);
  assert.deepEqual(r.mine.banishedZone.map((c) => c.name), ['Warrior']);
  const equips = r.mine.st.map((z) => z.card || z).filter((c) => c.exists);
  assert.equal(equips.length, 2);
  assert.ok(equips.every((c) => c.equipMonster && c.equippedTo.id === lancer.id && c.equippedTo.index === 2));
  const stats = currentStats({ host: 'ann', opponent: 'bob', hostBoard: r.mine, guestBoard: r.theirs, duel: {} }, 'hostBoard', 2);
  assert.equal(stats.atk, 2300);
  // Not from the hand or a Spell & Trap Zone: only a monster on the field can equip.
  const fromGy = applyStep({ mine: { ...board(), banishedZone: [mon('Fish B', 'Fish')] }, theirs: board(), step, picks: [{ side: 'mine', zone: 'banished', index: 0, card: mine.banishedZone[0] }], me: 'ann', opponent: 'bob', self: { side: 'mine', zone: 'hand', index: 0, id: lancer.id } });
  assert.equal(fromGy.blocked, 'Only a monster on the field can do this.');
});

test('Thousand-Eyes Restrict still equips only 1 monster (max. 1)', () => {
  const p = parseActions(mon('Thousand-Eyes Restrict', 'Spellcaster', { desc: 'Other monsters on the field cannot change their battle positions or attack. Once per turn: You can target 1 monster your opponent controls; equip that target to this card (max. 1). This card\'s ATK/DEF become equal to that equipped monster\'s. If this card would be destroyed by battle, destroy that equipped monster instead.' }));
  const step = p.effects.flatMap((e) => e.steps).find((s) => s.do === 'equipTo');
  assert.equal(step.max1, true);
  // Destiny HERO - Plasma (no "max. 1", 1 monster on the field): still one at a time, as before.
  const plasma = parseActions(mon('Destiny HERO - Plasma', 'Warrior', { desc: 'Once per turn: You can target 1 face-up monster your opponent controls; equip that target to this card.' }));
  assert.equal(plasma.effects[0].steps[0].max1, true);
});

test('Sea Lancer: destroyed by battle, it stays while its controller chooses what goes instead', () => {
  const lancer = mon('Sea Lancer', 'Beast-Warrior', { level: 5, atk: 1300, desc: SEA_LANCER });
  const fish = mon('Fish A', 'Fish', { equipMonster: true, equippedTo: { board: 'hostBoard', index: 2, id: lancer.id } });
  const attacker = mon('Big', 'Dragon', { user: 'bob', atk: 3000 });
  const before = { host: 'ann', opponent: 'bob', hostBoard: board(), guestBoard: board(), duel: { turn: 4, turnPlayer: 'bob', phase: 'battle', log: [] } };
  before.hostBoard.m1[2] = lancer;
  before.hostBoard.st[1] = fish;
  before.guestBoard.m1[1] = attacker;
  before.duel.pendingAttack = { by: 'bob', status: 'declared', attackerIndex: 1, attackerId: attacker.id, targetIndex: 2, targetId: lancer.id, at: 1 };
  const after = structuredClone(before);
  after.duel.pendingAttack = null;
  after.hostBoard.m1[2] = blank();
  after.hostBoard.graveyard.push({ ...lancer, exists: false });
  const out = applyBattleSubstitutes(before, after);
  assert.equal((out.hostBoard.m1[2].card || out.hostBoard.m1[2]).name, 'Sea Lancer');
  assert.ok((out.hostBoard.m1[2].card || out.hostBoard.m1[2]).saving);
  assert.deepEqual(out.hostBoard.graveyard, []);
});
