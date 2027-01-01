// "If this card destroys an opponent's monster by battle": also when that monster attacked it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { findTriggers } from '../shared/triggers.js';
import { clashBattle } from '../shared/attack-responses.js';

const blank = () => ({ exists: false, defenseMode: false });
const row = () => Array.from({ length: 7 }, blank);
const board = () => ({ lifePoints: 8000, m1: row(), st: row(), hand: [], graveyard: [], banishedZone: [] });
const mon = (name, user, desc = '', extra = {}) => ({ id: name.length * 1000 + name.charCodeAt(0), uid: name, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'LIGHT', level: 4, atk: 1500, def: 1000, user, exists: true, set: false, defensePosition: false, desc, ...extra });
const NOVA = mon('Elemental HERO Nova Master', 'bob', "Must be Fusion Summoned. If this card destroys an opponent's monster by battle: Draw 1 card.", { type: 'Fusion Monster', frameType: 'fusion', atk: 2600 });

// ann's monster attacks bob's: what bob's (or `me`'s) cards see once the attack is over.
function attacked(mine, { foe = mon('Big Attacker', 'ann'), st = null, change = () => {}, start = () => {}, me = 'bob' } = {}) {
  const before = { host: 'ann', opponent: 'bob', hostBoard: board(), guestBoard: board(), duel: { startedAt: 1, turn: 4, turnPlayer: 'ann', phase: 'battle', log: [], event: { by: 'ann', kind: 'attack' }, pendingAttack: { by: 'ann', board: 'hostBoard', at: 77, status: 'declared', attackerIndex: 2, attackerId: foe.uid, attackerUid: foe.uid, targetIndex: 3, targetId: mine.uid, targetUid: mine.uid } } };
  before.hostBoard.m1[2] = foe;
  before.guestBoard.m1[3] = mine;
  if (st) before.guestBoard.st[1] = st;
  start(before);
  const after = structuredClone(before);
  after.duel.pendingAttack = null;
  after.duel.event = { by: 'bob', kind: 'noResponse' };
  after.hostBoard.m1[2] = blank();
  after.hostBoard.graveyard = [{ ...foe, exists: false, destroyedTurn: 4 }];
  change(after, before);
  return findTriggers(before, after, { me, board: me === 'bob' ? 'guestBoard' : 'hostBoard' });
}
const names = (found, trigger = 'battleKill') => found.filter((f) => f.effect.trigger === trigger).map((f) => [f.card.name, f.what, f.self.index, f.self.battled && f.self.battled.zone]);
const SEEN = [['Elemental HERO Nova Master', 'destroyed Big Attacker by battle', 3, 'graveyard']];

test('a defending monster that destroys its attacker by battle is offered its effect (Nova Master)', () => {
  assert.deepEqual(names(attacked(NOVA)), SEEN);
  // Attacked while face-down, and flipped by it; the attacking player working out the damage leaves no event.
  assert.deepEqual(names(attacked({ ...NOVA, set: true }, { change: (a) => { a.guestBoard.m1[3] = NOVA; } })), SEEN);
  assert.deepEqual(names(attacked(NOVA, { change: (a, b) => { a.duel.event = b.duel.event; } })), SEEN);
  // Only its player is asked.
  assert.deepEqual(names(attacked(NOVA, { me: 'ann' })), []);
});

test('not when the attacker was destroyed by something else, or nothing was', () => {
  for (const kind of ['stopped', 'attackerGone', 'cancelled', 'targetGone']) assert.deepEqual(names(attacked(NOVA, { change: (a) => { a.duel.event = { by: 'bob', kind }; } })), [], kind);
  // Mirror Force destroyed it first, with the attack still waiting.
  assert.deepEqual(names(attacked(NOVA, { start: (b) => { b.hostBoard.graveyard = [b.hostBoard.m1[2]]; b.hostBoard.m1[2] = blank(); } })), []);
  // The server ended the attack: only its log says so (saving.js).
  assert.deepEqual(names(attacked(NOVA, { change: (a, b) => { a.duel.event = b.duel.event; a.duel.log = [{ at: 9, text: 'The attack ended: the attacking monster is no longer on the field.' }]; } })), []);
  // The attacker survived; or both were destroyed.
  assert.deepEqual(names(attacked(NOVA, { change: (a, b) => { a.hostBoard = b.hostBoard; } })), []);
  assert.deepEqual(names(attacked(NOVA, { change: (a) => { a.guestBoard.m1[3] = blank(); a.guestBoard.graveyard = [NOVA]; } })), []);
});

test('not when the attacker battled another monster instead (Ancient Lamp)', () => {
  const other = mon('Strong Friend', 'ann', '', { atk: 3000 });
  const found = attacked(NOVA, {
    start: (b) => { b.hostBoard.m1[4] = other; },
    change: (a, b) => {
      const now = clashBattle({ mine: b.guestBoard, theirs: b.hostBoard, duel: b.duel, stat: (i) => b.hostBoard.m1[i], me: 'bob', chosen: 4 });
      assert.deepEqual(now.names, ['Big Attacker']);
      a.guestBoard = now.mine; a.hostBoard = now.theirs; a.duel.event = b.duel.event;
    },
  });
  assert.deepEqual(names(found), []);
});

test('effects that attack again, or only count its own attacks, stay with the attacker', () => {
  const bergzak = mon("Koa'ki Meiru Bergzak", 'bob', "If this card destroys an opponent's monster by battle, it can attack once again in a row.", { atk: 2000 });
  assert.deepEqual(names(attacked(bergzak)), []);
  const marshal = mon('Ally of Justice Field Marshal', 'bob', 'When this card attacks a face-down Defense Position monster, destroys it by battle, and sends it to the Graveyard, draw 1 card.', { atk: 2900 });
  assert.deepEqual(names(attacked(marshal)), []);
});

test('what it must have destroyed still counts (Insect Princess: an Insect)', () => {
  const princess = mon('Insect Princess', 'bob', 'If this card destroys an Insect monster by battle: This card gains 500 ATK.', { atk: 1900 });
  const zombie = mon('Red-Eyes Zombie Dragon', 'bob', 'When this card destroys a Zombie monster by battle and sends it to the GY: You can Special Summon that Zombie monster.', { atk: 2400 });
  for (const [card, race] of [[princess, 'Insect'], [zombie, 'Zombie']]) {
    assert.equal(names(attacked(card, { foe: mon('Big Attacker', 'ann', '', { race }) })).length, 1, card.name);
    assert.deepEqual(names(attacked(card)), [], card.name);
  }
});

test('Armory Arm: a battle its monster won while attacked counts, Mirror Force does not', () => {
  const arm = { ...mon('Armory Arm', 'bob', 'Once per turn, you can either: Target 1 monster on the field; equip this card to that target, OR: Unequip this card and Special Summon it in Attack Position. While equipped by this effect, that target gains 1000 ATK. If that target destroys a monster by battle and sends it to the Graveyard: Inflict damage to your opponent equal to the ATK of the destroyed monster in the Graveyard.', { type: 'Synchro Monster', frameType: 'synchro' }), equippedTo: { board: 'guestBoard', index: 3, id: NOVA.id, uid: NOVA.uid } };
  const seen = (o = {}) => names(attacked(NOVA, { st: arm, ...o }), 'equippedKill').map((x) => x[0]);
  assert.deepEqual(seen(), ['Armory Arm']);
  assert.deepEqual(seen({ start: (b) => { b.hostBoard.graveyard = [b.hostBoard.m1[2]]; b.hostBoard.m1[2] = blank(); }, change: (a) => { a.duel.event = { by: 'bob', kind: 'attackerGone' }; } }), []);
});

test('A Union monster equipped to the winner has its effect offered (Oilman)', () => {
  const oil = mon('Oilman', 'bob', 'Once per turn, you can either: Target 1 Machine-Type monster you control; equip this card to that target, OR: Unequip this card and Special Summon it in Attack Position. While equipped by this effect, if the equipped monster destroys an opponent\'s monster by battle: Draw 1 card.', { type: 'Union Effect Monster', equippedTo: { id: NOVA.id, uid: NOVA.uid, board: 'guestBoard', index: 3 } });
  const seen = (o = {}) => names(attacked(NOVA, { st: oil, ...o }), 'equippedKill').map((x) => x[0]);
  assert.deepEqual(seen(), ['Oilman']);
});
