import test from 'node:test';
import assert from 'node:assert/strict';
import { applyRoomRules } from '../src/rules.js';
import { parseActions, triggerOf, applyStep } from '../shared/card-actions.js';
import { findTriggers } from '../shared/triggers.js';
import { attackProblems, restrictionLabels } from '../shared/restrictions.js';
import { currentStats } from '../shared/stats.js';
import { countdownOf } from '../shared/countdowns.js';

const blank = () => ({ card: { defenseMode: false, exists: false } });
const board = (lp = 8000) => ({ m1: [0, 1, 2, 3, 4, 5].map(blank), st: [0, 1, 2, 3, 4, 5, 6].map(blank), hand: [], graveyard: [], banishedZone: [], lifePoints: lp });
let nextId = 1000;
const mon = (name, user, extra = {}) => ({ name, type: 'Effect Monster', race: 'Warrior', level: 4, atk: 1600, def: 1000, id: nextId++, exists: true, user, ...extra });
const room = (extra = {}) => ({ host: 'ann', opponent: 'bob', hostBoard: board(), guestBoard: board(), duel: { turn: 3, turnPlayer: 'ann', phase: 'main1', log: [] }, ...extra });

const TOMATO = 'When this card is destroyed by battle and sent to the GY: You can Special Summon 1 DARK monster with 1500 or less ATK from your Deck, in Attack Position.';

test('"destroyed by battle and sent to the GY" is a trigger, for battle only', () => {
  assert.deepEqual(triggerOf(TOMATO), { trigger: 'graveyard', fromField: true, destroyed: true, cause: 'battle' });
  assert.equal(triggerOf('When this card is destroyed by battle and sent to the Graveyard, inflict 500 damage to your opponent.').cause, 'battle');
  assert.equal(triggerOf('When this card is destroyed and sent to the Graveyard by an opponent\'s card effect, inflict 2000 damage to your opponent.').byOpponent, true);
  // "while equipped to a monster": not understood, so not rewritten into a trigger.
  assert.equal(triggerOf('When this card is sent to the Graveyard while equipped to a monster, select 1 card on the field, and destroy it.'), null);
  const golem = parseActions({ id: 1, name: 'Mine Golem', type: 'Effect Monster', desc: 'When this card is destroyed by battle and sent to the Graveyard, inflict 500 damage to your opponent.' });
  assert.equal(golem.left.length, 0);
  assert.equal(golem.effects[0].trigger, 'graveyard');
  assert.equal(golem.effects[0].cause, 'battle');
});

test('the trigger fires when destroyed by battle, not by a card effect', () => {
  const tomato = mon('Mystic Tomato', 'ann', { desc: TOMATO, race: 'Plant' });
  const before = room();
  before.hostBoard.m1[2] = tomato;
  before.guestBoard.m1[1] = mon('Attacker', 'bob', { atk: 2000 });
  before.duel = { ...before.duel, turnPlayer: 'bob', phase: 'battle', pendingAttack: { by: 'bob', attackerIndex: 1, attackerId: before.guestBoard.m1[1].id, targetIndex: 2, targetId: tomato.id } };
  const after = structuredClone(before);
  after.hostBoard.m1[2] = blank();
  after.hostBoard.graveyard = [{ ...tomato, exists: false }];
  after.duel.pendingAttack = null;
  const battle = findTriggers(before, after, { me: 'ann', board: 'hostBoard' });
  assert.equal(battle.length, 1);
  assert.equal(battle[0].what, 'was destroyed by battle');
  // The same, but no attack: destroyed by a card effect.
  const b2 = structuredClone(before); b2.duel.pendingAttack = null;
  const a2 = structuredClone(after);
  assert.equal(findTriggers(b2, a2, { me: 'ann', board: 'hostBoard' }).length, 0);
});

test('Equip Spells: back on top of the Deck, "cannot attack", Mask of the Accursed, Megamorph', () => {
  const axe = parseActions({ id: 2, name: 'Axe of Despair', type: 'Spell Card', race: 'Equip', desc: 'The equipped monster gains 1000 ATK. When this card is sent from the field to the Graveyard: You can Tribute 1 monster; place this card on the top of your Deck.' });
  assert.equal(axe.effects[0].trigger, 'graveyard');
  const back = axe.effects[0].steps[1];
  assert.deepEqual([back.to, back.top, back.pick.self], ['deck', true, true]);
  // Carried out from the graveyard: it leaves for the top of the Deck.
  const mine = board();
  mine.graveyard = [{ name: 'Axe of Despair', id: 77, user: 'ann' }];
  const r = applyStep({ step: back, mine, theirs: board(), self: { side: 'mine', zone: 'graveyard', index: 0, id: 77, card: mine.graveyard[0] }, picks: [{ key: 'self', card: mine.graveyard[0], side: 'mine', zone: 'graveyard', index: 0 }], me: 'ann', opponent: 'bob' });
  assert.equal(r.mine.graveyard.length, 0);
  assert.deepEqual(r.toDeck.map((x) => [x.card.name, x.top]), [['Axe of Despair', true]]);

  const rm = room();
  const victim = mon('Victim', 'bob');
  rm.guestBoard.m1[1] = victim;
  rm.hostBoard.st[1] = { name: 'Mask of the Accursed', type: 'Spell Card', race: 'Equip', id: 88, exists: true, user: 'ann', desc: 'The equipped monster cannot attack. Once per turn, during your Standby Phase: Inflict 500 damage to the controller of the equipped monster.', equippedTo: { board: 'guestBoard', index: 1, id: victim.id } };
  assert.match(attackProblems({ attacker: victim, attackerIndex: 1, target: null, mine: rm.guestBoard, theirs: rm.hostBoard, turn: 3 }).join(' '), /Mask of the Accursed stops Victim attacking/);
  assert.ok(restrictionLabels(victim, 3, { own: rm.guestBoard, other: rm.hostBoard }).includes("Can't attack"));
  // Ann's Standby Phase: Bob, who controls the monster, takes 500.
  const before = structuredClone(rm); before.duel = { ...before.duel, turn: 4, phase: 'draw', turnPlayer: 'ann' };
  const after = structuredClone(before); after.duel.phase = 'standby';
  assert.equal(applyRoomRules(before, after).guestBoard.lifePoints, 7500);
  // Paralyzing Potion doesn't stop a Machine.
  const potion = { name: 'Paralyzing Potion', type: 'Spell Card', race: 'Equip', id: 89, exists: true, user: 'ann', desc: 'A non Machine-Type monster equipped with this card cannot attack.' };
  const machine = mon('Robot', 'bob', { race: 'Machine' });
  const b2 = board(); b2.st[2] = { ...potion, equippedTo: { board: 'guestBoard', index: 1, id: machine.id } };
  assert.equal(attackProblems({ attacker: machine, attackerIndex: 1, target: null, mine: board(), theirs: b2, turn: 3 }).length, 0);

  // Megamorph: double while its controller has less LP, half while more.
  const mm = room();
  mm.hostBoard.m1[1] = mon('Swordsman', 'ann', { atk: 1500 });
  mm.hostBoard.st[1] = { name: 'Megamorph', type: 'Spell Card', race: 'Equip', id: 90, exists: true, user: 'ann', desc: "While your LP is lower than your opponent's, the equipped monster's ATK becomes double its original ATK. While your LP is higher, the equipped monster's ATK becomes half its original ATK.", equippedTo: { board: 'hostBoard', index: 1, id: mm.hostBoard.m1[1].id } };
  assert.equal(currentStats(mm, 'hostBoard', 1).atk, 1500);
  mm.hostBoard.lifePoints = 4000;
  assert.equal(currentStats(mm, 'hostBoard', 1).atk, 3000);
  mm.hostBoard.lifePoints = 9000;
  assert.equal(currentStats(mm, 'hostBoard', 1).atk, 750);
});

test('countdowns: Swords of Revealing Light and Swords of Concealing Light leave on time', () => {
  const sorl = { name: 'Swords of Revealing Light', type: 'Spell Card', race: 'Normal', id: 91, user: 'ann', desc: "After this card's activation, it remains on the field, but you must destroy it during the End Phase of your opponent's 3rd turn. When this card is activated: If your opponent controls a face-down monster, flip all monsters they control face-up. While this card is face-up on the field, your opponent's monsters cannot declare an attack." };
  assert.deepEqual(countdownOf(sorl), { kind: 'end', n: 3 });
  // Activated on Ann's turn 3: Bob's turns are 4, 6 and 8; it goes in the End Phase of turn 8.
  let prev = room();
  let next = structuredClone(prev); next.hostBoard.st[1] = { ...sorl, exists: true };
  let cur = applyRoomRules(prev, next);
  assert.equal(cur.hostBoard.st[1].goesTurn, 8);
  assert.equal(restrictionLabels(cur.hostBoard.st[1], 3, {}).includes('Leaves in 3 turns'), true);
  const step = (turn, phase, turnPlayer) => { const n = structuredClone(cur); n.duel = { ...n.duel, turn, phase, turnPlayer }; const r = applyRoomRules(cur, n); cur = r; return r; };
  step(8, 'main1', 'bob');
  assert.equal(cur.hostBoard.st[1].exists, true);
  step(8, 'end', 'bob');
  assert.equal(cur.hostBoard.st[1].card ? cur.hostBoard.st[1].card.exists : cur.hostBoard.st[1].exists, false);
  assert.equal(cur.hostBoard.graveyard.at(-1).name, 'Swords of Revealing Light');
  assert.equal(cur.hostBoard.graveyard.at(-1).goesTurn, undefined);

  // Swords of Concealing Light: Ann's 2nd Standby Phase after activation (turn 3 -> turn 7).
  const socl = { name: 'Swords of Concealing Light', type: 'Spell Card', race: 'Continuous', id: 92, user: 'ann', desc: 'Destroy this card during your 2nd Standby Phase after activation. When this card resolves, change all monsters your opponent controls to face-down Defense Position.' };
  prev = room();
  next = structuredClone(prev); next.hostBoard.st[2] = { ...socl, exists: true };
  cur = applyRoomRules(prev, next);
  assert.equal(cur.hostBoard.st[2].goesTurn, 7);
  step(5, 'standby', 'ann');
  assert.equal(cur.hostBoard.st[2].exists, true);
  step(7, 'standby', 'ann');
  assert.equal(cur.hostBoard.graveyard.at(-1).name, 'Swords of Concealing Light');
});
