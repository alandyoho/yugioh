import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, applyStep, candidates } from '../shared/card-actions.js';
import { findTriggers } from '../shared/triggers.js';

const blank = () => ({ card: { defenseMode: false, exists: false } });
const board = () => ({ m1: [0, 1, 2, 3, 4, 5].map(blank), st: [0, 1, 2, 3, 4, 5, 6].map(blank), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, deckCount: 30 });
let nextId = 7000;
const mon = (name, user, desc = '', extra = {}) => ({ name, type: 'Effect Monster', race: 'Warrior', attribute: 'LIGHT', level: 4, atk: 1600, def: 1000, desc, id: nextId++, exists: true, user, ...extra });
const room = () => ({ host: 'ann', opponent: 'bob', hostBoard: board(), guestBoard: board(), duel: { turn: 3, turnPlayer: 'ann', phase: 'battle', log: [], startedAt: 1 } });
const attack = (r, attacker, target, index = 1, targetIndex = 2) => {
  r.duel.pendingAttack = { by: 'ann', status: 'declared', attackerIndex: index, attackerId: attacker.id, attackerName: attacker.name, targetIndex: target ? targetIndex : null, targetId: target ? target.id : null };
};

const REAPER = 'When this card inflicts battle damage to your opponent: Discard 1 random card from their hand.';
test('Spirit Reaper: a random discard when it inflicts battle damage', () => {
  const reaper = mon('Spirit Reaper', 'ann', REAPER, { atk: 300 });
  const before = room();
  before.hostBoard.m1[1] = reaper;
  before.guestBoard.hand = [mon('A', 'bob'), mon('B', 'bob'), mon('C', 'bob')];
  attack(before, reaper, null);
  const after = structuredClone(before);
  after.duel.pendingAttack = null;
  after.guestBoard.lifePoints = 7700;
  const found = findTriggers(before, after, { me: 'ann', board: 'hostBoard' });
  assert.equal(found.length, 1);
  assert.equal(found[0].effect.trigger, 'battleDamage');
  const step = found[0].effect.steps[0];
  const options = candidates({ mine: after.hostBoard, theirs: after.guestBoard, step, self: found[0].self });
  assert.equal(options.length, 1);
  const r = applyStep({ mine: after.hostBoard, theirs: after.guestBoard, step, picks: options, me: 'ann', opponent: 'bob', self: found[0].self });
  assert.equal(r.theirs.hand.length, 2);
  assert.equal(r.theirs.graveyard.length, 1);
  // No damage: nothing to do.
  const none = structuredClone(before);
  none.duel.pendingAttack = null;
  assert.equal(findTriggers(before, none, { me: 'ann', board: 'hostBoard' }).length, 0);
});

test('"by a direct attack" only counts a direct attack', () => {
  const c = mon('Direct', 'ann', 'When this card inflicts battle damage to your opponent by a direct attack: Draw 1 card.');
  const target = mon('Wall', 'bob', '', { atk: 0, def: 0 });
  const before = room();
  before.hostBoard.m1[1] = c;
  before.guestBoard.m1[2] = target;
  attack(before, c, target);
  const after = structuredClone(before);
  after.duel.pendingAttack = null;
  after.guestBoard.m1[2] = blank();
  after.guestBoard.graveyard = [{ ...target, exists: false }];
  after.guestBoard.lifePoints = 6400;
  assert.equal(findTriggers(before, after, { me: 'ann', board: 'hostBoard' }).length, 0);
});

test('Don Zaloog keeps its trigger on each bulleted choice', () => {
  const p = parseActions({ name: 'Don Zaloog', type: 'Effect Monster', id: 1, desc: 'When this card inflicts battle damage to your opponent: You can activate 1 of these effects.\n● Discard 1 random card from their hand.\n● Send the top 2 cards of their Deck to the GY.' });
  assert.ok(p.effects.length >= 1);
  for (const e of p.effects) assert.equal(e.trigger, 'battleDamage');
});

const LADY = "After damage calculation, when this card battles an opponent's monster: You can banish that monster, also banish this card.";
test('D.D. Warrior Lady banishes the monster it battled and itself', () => {
  const lady = mon('D.D. Warrior Lady', 'ann', LADY, { atk: 1500 });
  const foe = mon('Big Foe', 'bob', '', { atk: 2400 });
  const before = room();
  before.hostBoard.m1[1] = lady;
  before.guestBoard.m1[2] = foe;
  attack(before, lady, foe);
  // The Lady is destroyed; the foe survives.
  const after = structuredClone(before);
  after.duel.pendingAttack = null;
  after.hostBoard.m1[1] = blank();
  after.hostBoard.graveyard = [{ ...lady, exists: false }];
  after.hostBoard.lifePoints = 7100;
  const found = findTriggers(before, after, { me: 'ann', board: 'hostBoard' }).filter((t) => t.effect.trigger === 'battled');
  assert.equal(found.length, 1);
  let mine = after.hostBoard, theirs = after.guestBoard;
  for (const step of found[0].effect.steps) {
    const picks = candidates({ mine, theirs, step, self: found[0].self });
    assert.equal(picks.length, 1, step.pick.battled ? 'the foe' : 'herself');
    ({ mine, theirs } = applyStep({ mine, theirs, step, picks, me: 'ann', opponent: 'bob', self: found[0].self }));
  }
  assert.deepEqual(theirs.banishedZone.map((c) => c.name), ['Big Foe']);
  assert.deepEqual(mine.banishedZone.map((c) => c.name), ['D.D. Warrior Lady']);
  assert.equal(theirs.m1[2].card.exists, false);
});

test('Damage equal to the destroyed monster\'s ATK, and destroying the monster that destroyed this card', () => {
  const p = parseActions({ name: 'Killer', type: 'Effect Monster', id: 2, desc: "When this card destroys an opponent's monster by battle and sends it to the Graveyard: Inflict damage to your opponent equal to the destroyed monster's ATK." });
  const [choose, lp] = p.effects[0].steps;
  assert.equal(choose.pick.battled, true);
  assert.equal(lp.equalTo, 'atk');
  const q = parseActions({ name: 'Avenger', type: 'Effect Monster', id: 3, desc: 'When this card is destroyed by battle and sent to the Graveyard: Destroy the monster that destroyed this card.' });
  assert.equal(q.effects[0].steps[0].pick.battled, true);

  const avenger = mon('Avenger', 'ann', 'When this card is destroyed by battle and sent to the Graveyard: Destroy the monster that destroyed this card.', { atk: 1000 });
  const foe = mon('Foe', 'bob', '', { atk: 2000 });
  const before = room();
  before.duel.turnPlayer = 'bob';
  before.hostBoard.m1[1] = avenger;
  before.guestBoard.m1[3] = foe;
  before.duel.pendingAttack = { by: 'bob', attackerIndex: 3, attackerId: foe.id, targetIndex: 1, targetId: avenger.id };
  const after = structuredClone(before);
  after.duel.pendingAttack = null;
  after.hostBoard.m1[1] = blank();
  after.hostBoard.graveyard = [{ ...avenger, exists: false }];
  const found = findTriggers(before, after, { me: 'ann', board: 'hostBoard' });
  assert.equal(found.length, 1);
  const step = found[0].effect.steps[0];
  const picks = candidates({ mine: after.hostBoard, theirs: after.guestBoard, step, self: found[0].self });
  assert.deepEqual(picks.map((o) => [o.card.name, o.zone, o.index]), [['Foe', 'monsters', 3]]);
});
