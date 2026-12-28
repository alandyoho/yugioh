import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, applyStep, candidates, describeStep } from '../shared/card-actions.js';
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
  // Both bullets share one choice: only 1 of them is used.
  assert.equal(p.effects.length, 2);
  assert.equal(new Set(p.effects.map((e) => e.choice)).size, 1);
  assert.ok(p.effects[0].choice);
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

import { applyRestrictions } from '../shared/restrictions.js';
const plain = (over) => ({ direct: false, attackerDestroyed: false, targetDestroyed: false, damageToDefender: 0, damageToAttacker: 0, ...over });

test('Destroyed at the start of the Damage Step, without damage calculation', () => {
  const sasuke = mon('Sasuke Samurai', 'ann', 'At the start of the Damage Step, if this card attacks a face-down Defense Position monster: Destroy that face-down monster.', { atk: 500 });
  const wall = mon('Wall', 'bob', '', { atk: 0, def: 2500, set: true, defensePosition: true });
  const r = applyRestrictions(plain({ defending: true, damageToAttacker: 2000 }), sasuke, wall, {});
  assert.equal(r.targetDestroyed, true);
  assert.equal(r.damageToAttacker, 0);
  assert.equal(r.beforeDamage, 'target');
  // Face-up: no.
  assert.equal(applyRestrictions(plain({ defending: true, damageToAttacker: 2000 }), sasuke, { ...wall, set: false }, {}).targetDestroyed, false);
  // Drillroid: any Defense Position monster, before damage calculation.
  const drill = mon('Drillroid', 'ann', 'Before damage calculation, if this card attacks a Defense Position monster: Destroy that monster.');
  assert.equal(applyRestrictions(plain({ defending: true }), drill, { ...wall, set: false }, {}).targetDestroyed, true);
  // "battles": also when it is attacked (Ally of Justice Core Destroyer and a LIGHT attacker).
  const core = mon('Ally of Justice Core Destroyer', 'bob', 'At the start of the Damage Step, if this card battles a LIGHT monster: Destroy that monster.', { attribute: 'DARK' });
  const hit = applyRestrictions(plain({ attackerDestroyed: true, damageToAttacker: 100 }), mon('Lightray', 'ann', '', { attribute: 'LIGHT', atk: 3000 }), core, {});
  assert.equal(hit.attackerDestroyed, true);
  assert.equal(hit.targetDestroyed, false);
  assert.equal(hit.damageToAttacker, 0);
  // Catastor's "face-up non-DARK".
  const catastor = mon('Ally of Justice Catastor', 'ann', 'At the start of the Damage Step, if this card battles a face-up non-DARK monster: Destroy that monster.', { atk: 1200 });
  assert.equal(applyRestrictions(plain({ attackerDestroyed: true }), catastor, mon('B', 'bob', '', { attribute: 'DARK', atk: 2000 }), {}).beforeDamage, undefined);
  assert.equal(applyRestrictions(plain({ attackerDestroyed: true }), catastor, mon('B', 'bob', '', { attribute: 'EARTH', atk: 2000 }), {}).beforeDamage, 'target');
});

const KREBONS = 'When this card is targeted for an attack: You can pay 800 LP; negate the attack.';
test('Krebons: targeted for an attack, it can negate the attack', () => {
  const krebons = mon('Krebons', 'ann', KREBONS, { atk: 1200, type: 'Tuner Effect Monster' });
  const foe = mon('Foe', 'bob', '', { atk: 2000 });
  const before = room();
  before.duel.turnPlayer = 'bob';
  before.hostBoard.m1[1] = krebons;
  before.guestBoard.m1[3] = foe;
  const after = structuredClone(before);
  after.duel.pendingAttack = { by: 'bob', status: 'declared', attackerIndex: 3, attackerId: foe.id, attackerName: 'Foe', targetIndex: 1, targetId: krebons.id };
  const found = findTriggers(before, after, { me: 'ann', board: 'hostBoard' });
  assert.deepEqual(found.map((t) => t.effect.trigger), ['attackTargeted']);
  assert.deepEqual(found[0].effect.steps.map((s) => s.do), ['lp', 'negateAttack']);
  // Not when the attack is only being answered (status changes), or for a direct attack.
  const later = structuredClone(after);
  later.duel.pendingAttack.status = 'responding';
  assert.equal(findTriggers(after, later, { me: 'ann', board: 'hostBoard' }).length, 0);
});

test('Gentlemander: an opponent\'s attack lets it be Special Summoned from the hand', () => {
  const gent = { ...mon('Gentlemander', 'ann', "When an opponent's monster declares an attack: You can Special Summon this card from your hand. Your opponent's monsters cannot attack any monsters, except this one."), exists: false };
  const fader = { ...mon('Battle Fader', 'ann', "When an opponent's monster declares a direct attack: You can Special Summon this card from your hand, then end the Battle Phase."), exists: false };
  const foe = mon('Foe', 'bob', '', { atk: 2000 });
  const before = room();
  before.duel.turnPlayer = 'bob';
  before.hostBoard.hand = [gent, fader];
  before.guestBoard.m1[3] = foe;
  const after = structuredClone(before);
  after.duel.pendingAttack = { by: 'bob', status: 'declared', attackerIndex: 3, attackerId: foe.id, attackerName: 'Foe', targetIndex: null, targetId: null };
  const found = findTriggers(before, after, { me: 'ann', board: 'hostBoard' });
  // Battle Fader is answered from the attack response list instead.
  assert.deepEqual(found.map((t) => [t.card.name, t.self.zone]), [['Gentlemander', 'hand']]);
});

test('Robbin\' Goblin: each time one of your monsters inflicts battle damage', () => {
  const goblin = { name: "Robbin' Goblin", type: 'Trap Card', race: 'Continuous', id: nextId++, exists: true, user: 'ann', desc: 'Each time a monster you control inflicts Battle Damage to your opponent, your opponent discards 1 random card.' };
  const fangs = { name: 'Poison Fangs', type: 'Spell Card', race: 'Continuous', id: nextId++, exists: true, user: 'ann', desc: "Each time a Beast-Type monster inflicts Battle Damage to your opponent's Life Points, inflict 500 damage to your opponent's Life Points." };
  const hitter = mon('Hitter', 'ann', '', { atk: 1000, race: 'Warrior' });
  const before = room();
  before.hostBoard.st[1] = goblin;
  before.hostBoard.st[2] = fangs;
  before.hostBoard.m1[1] = hitter;
  before.guestBoard.hand = [mon('A', 'bob')];
  attack(before, hitter, null);
  const after = structuredClone(before);
  after.duel.pendingAttack = null;
  after.guestBoard.lifePoints = 7000;
  const found = findTriggers(before, after, { me: 'ann', board: 'hostBoard' });
  // Not Poison Fangs: the attacker isn't a Beast.
  assert.deepEqual(found.map((t) => t.card.name), ["Robbin' Goblin"]);
  assert.equal(found[0].effect.steps[0].pick.random, true);
});

test('Sending the top cards of the opponent\'s Deck: a step for the server', () => {
  const p = parseActions({ name: 'Iron Chain Dragon', type: 'Effect Monster', id: 9, desc: "When this card inflicts battle damage to your opponent: Send the top 3 cards of your opponent's Deck to the GY." });
  assert.deepEqual(p.effects[0].steps, [{ do: 'millTheirs', n: 3 }]);
  assert.equal(p.effects[0].trigger, 'battleDamage');
});

import { attackStepProblem } from '../shared/card-actions.js';
test('"Negate the attack" needs an attack, "End the Battle Phase" the Battle Phase', () => {
  const negate = { steps: [{ do: 'negateAttack' }] };
  const end = { steps: [{ do: 'endBattle' }] };
  assert.match(attackStepProblem(negate, { phase: 'main1' }, 'ann'), /no attack/);
  assert.match(attackStepProblem(negate, { phase: 'battle', pendingAttack: { by: 'ann' } }, 'ann'), /no attack/, 'not your own attack');
  assert.equal(attackStepProblem(negate, { phase: 'battle', pendingAttack: { by: 'bob' } }, 'ann'), null);
  assert.match(attackStepProblem(end, { phase: 'main2' }, 'ann'), /Battle Phase/);
  assert.equal(attackStepProblem(end, { phase: 'battle' }, 'ann'), null);
  assert.equal(attackStepProblem({ steps: [{ do: 'draw', n: 1 }] }, {}, 'ann'), null);
});

import { applySpecial } from '../src/special-effects.js';
test('The server mills the opponent\'s Deck for a card that says so, and no more', () => {
  const zaloog = mon('Don Zaloog', 'ann', "When this card inflicts battle damage to your opponent: You can activate 1 of these effects.\n● Discard 1 random card from their hand.\n● Send the top 2 cards of their Deck to the GY.");
  const make = () => { const r = room(); r.hostBoard.m1[1] = zaloog; return r; };
  const deck = () => ({ mainDeck: [1, 2, 3, 4].map((i) => ({ name: `Card ${i}`, id: 9000 + i })), extraDeck: [] });
  const r = make(), theirs = deck();
  applySpecial({ room: r, mine: deck(), theirs, username: 'ann', request: { name: 'Don Zaloog', id: zaloog.id, mill: 2 } });
  assert.deepEqual(r.guestBoard.graveyard.map((c) => c.name), ['Card 1', 'Card 2']);
  assert.equal(theirs.mainDeck.length, 2);
  assert.equal(r.guestBoard.deckCount, 2);
  assert.throws(() => applySpecial({ room: make(), mine: deck(), theirs: deck(), username: 'ann', request: { name: 'Don Zaloog', id: zaloog.id, mill: 3 } }), /that many/);
  assert.throws(() => applySpecial({ room: make(), mine: deck(), theirs: deck(), username: 'ann', request: { name: 'Don Zaloog', id: 1, mill: 1 } }), /isn't yours/);
  // Another player's card won't do.
  const theirsCard = make();
  theirsCard.hostBoard.m1[1] = { ...zaloog, user: 'bob' };
  assert.throws(() => applySpecial({ room: theirsCard, mine: deck(), theirs: deck(), username: 'ann', request: { name: 'Don Zaloog', id: zaloog.id, mill: 1 } }), /isn't yours/);
});

test('"When this face-up card on the field is sent to the Graveyard (unless ...), you can" is a trigger', () => {
  const frog = parseActions({ name: 'Poison Draw Frog', type: 'Effect Monster', desc: 'When this face-up card on the field is sent to the Graveyard (unless it was attacked while face-down and destroyed by battle), you can draw 1 card.' });
  assert.equal(frog.effects.length, 1);
  assert.equal(frog.effects[0].trigger, 'graveyard');
  assert.equal(frog.effects[0].fromField, true);
  assert.equal(frog.effects[0].steps[0].do, 'draw');
  // A card that replaces its own destruction isn't read as a trigger.
  const pegasus = parseActions({ name: 'Crystal Beast Sapphire Pegasus', type: 'Effect Monster', desc: 'If this face-up card is destroyed in a Monster Zone, you can place it face-up in your Spell & Trap Zone as a Continuous Spell, instead of sending it to the GY.' });
  assert.ok(pegasus.effects.every((e) => !e.trigger));
});

test('The server draws for the opponent for a card that says so, and no more', () => {
  const defender = mon('Destiny HERO - Defender', 'ann', 'Once per turn, during each of your opponent\'s Standby Phases, while this card is in face-up Defense Position: Your opponent draws 1 card.');
  const make = () => { const r = room(); r.hostBoard.m1[1] = defender; return r; };
  const deck = () => ({ mainDeck: [1, 2, 3].map((i) => ({ name: `Card ${i}`, id: 9100 + i })), extraDeck: [] });
  const r = make(), theirs = deck();
  applySpecial({ room: r, mine: deck(), theirs, username: 'ann', request: { name: defender.name, id: defender.id, draw: 1 } });
  assert.deepEqual(r.guestBoard.hand.map((c) => c.name), ['Card 1']);
  assert.equal(r.guestBoard.deckCount, 2);
  assert.throws(() => applySpecial({ room: make(), mine: deck(), theirs: deck(), username: 'ann', request: { name: defender.name, id: defender.id, draw: 2 } }), /that many/);
  const step = parseActions({ name: 'X', type: 'Effect Monster', desc: 'If this card is destroyed by battle: Your opponent draws 1 card.' }).effects[0].steps[0];
  assert.deepEqual(step, { do: 'drawTheirs', n: 1 });
});

// After the battle: the older and shorter wordings, with conditions on the other monster.
const finishedFight = (mine, foe, { mineAttacks = true } = {}) => {
  const before = room();
  before.hostBoard.m1[1] = mine;
  before.guestBoard.m1[2] = foe;
  if (mineAttacks) attack(before, mine, foe);
  else before.duel.pendingAttack = { by: 'bob', status: 'declared', attackerIndex: 2, attackerId: foe.id, attackerName: foe.name, targetIndex: 1, targetId: mine.id };
  if (!mineAttacks) before.duel.turnPlayer = 'bob';
  const after = structuredClone(before);
  after.duel.pendingAttack = null;
  return findTriggers(before, after, { me: 'ann', board: 'hostBoard' }).filter((t) => t.effect.trigger === 'battled');
};
const parsedOf = (name, desc, extra) => mon(name, 'ann', desc, extra);
test('Garmr returns only a Level 4 or lower monster it battled', () => {
  const garmr = parsedOf('Garmr of the Nordic Beasts', 'If this card battles a Level 4 or lower monster, after damage calculation: You can return that monster to the hand.');
  assert.equal(finishedFight(garmr, mon('Small', 'bob', '', { level: 4 })).length, 1);
  assert.equal(finishedFight({ ...garmr, id: nextId++ }, mon('Big', 'bob', '', { level: 7 })).length, 0);
});
test('Karakuri Spider destroys a DARK monster it attacked', () => {
  const spider = parsedOf('Karakuri Spider', 'If this card attacks a DARK monster, destroy the attack target after damage calculation.');
  assert.equal(finishedFight(spider, mon('Dark', 'bob', '', { attribute: 'DARK' })).length, 1);
  assert.equal(finishedFight({ ...spider, id: nextId++ }, mon('Light', 'bob', '', { attribute: 'LIGHT' })).length, 0);
  assert.equal(finishedFight({ ...spider, id: nextId++ }, mon('Dark2', 'bob', '', { attribute: 'DARK' }), { mineAttacks: false }).length, 0, 'not when attacked');
});
test('Thousand Needles destroys the attacker when its DEF is higher', () => {
  const desc = 'When this Defense Position card is attacked and if the DEF of this card is higher than the ATK of the attacking monster, destroy the attacking monster at the end of the Damage Step.';
  const needles = () => parsedOf('Thousand Needles', desc, { def: 1700, defensePosition: true });
  const found = finishedFight(needles(), mon('Weak', 'bob', '', { atk: 1200 }), { mineAttacks: false });
  assert.equal(found.length, 1);
  assert.match(describeStep(found[0].effect.steps.at(-1)), /^Destroy the monster it battled/);
  assert.equal(finishedFight(needles(), mon('Strong', 'bob', '', { atk: 1800 }), { mineAttacks: false }).length, 0);
  assert.equal(finishedFight({ ...needles(), defensePosition: false }, mon('Weak2', 'bob', '', { atk: 1200 }), { mineAttacks: false }).length, 0, 'only in Defense Position');
});
test('Turbo Rocket: half the ATK of the attack target as damage', () => {
  const rocket = parsedOf('Turbo Rocket', 'If this card attacks, after damage calculation, inflict damage equal to half the ATK of the attack target to your opponent.');
  const found = finishedFight(rocket, mon('Target', 'bob', '', { atk: 1500 }));
  assert.equal(found.length, 1);
  assert.deepEqual(found[0].effect.steps.map((s) => [s.do, s.half || false]), [['choose', false], ['lp', true]]);
});

test('A-Counters: placed by "A" Cell Breeding Device, and -300 ATK/DEF each against an "Alien" monster', async () => {
  const { battleStats } = await import('../shared/stats.js');
  const device = parseActions({ name: '"A" Cell Breeding Device', type: 'Spell Card', race: 'Continuous', desc: 'During each of your Standby Phases, put 1 A-Counter on 1 face-up monster your opponent controls.' });
  assert.equal(device.effects.length, 1);
  const step = device.effects[0].steps[0];
  assert.equal(step.kind, 'A');
  assert.equal(describeStep(step), 'Place 1 A-Counter on 1 face-up monster your opponent controls');
  const r = room();
  const foe = mon('Big Foe', 'bob', '', { atk: 2000, def: 1500 });
  r.guestBoard.m1[2] = foe;
  let { theirs } = applyStep({ mine: r.hostBoard, theirs: r.guestBoard, step, picks: [{ side: 'theirs', zone: 'monsters', index: 2 }], me: 'ann', opponent: 'bob' });
  ({ theirs } = applyStep({ mine: r.hostBoard, theirs, step, picks: [{ side: 'theirs', zone: 'monsters', index: 2 }], me: 'ann', opponent: 'bob' }));
  assert.equal(theirs.m1[2].counters, 2);
  assert.equal(theirs.m1[2].aCounter, true);
  r.guestBoard = theirs;
  r.hostBoard.m1[1] = mon('Alien Warrior', 'ann', '', { atk: 1800 });
  const fight = battleStats(r, { attackerBoard: 'hostBoard', attackerIndex: 1, defenderBoard: 'guestBoard', targetIndex: 2 });
  assert.equal(fight.target.atk, 1400);
  assert.equal(fight.target.def, 900);
  // Not against a monster that isn't an "Alien".
  r.hostBoard.m1[1] = mon('Plain Warrior', 'ann', '', { atk: 1800 });
  assert.equal(battleStats(r, { attackerBoard: 'hostBoard', attackerIndex: 1, defenderBoard: 'guestBoard', targetIndex: 2 }).target.atk, 2000);
});

test('Damage Step wordings: Sasuke Samurai #4, Ally of Justice Thousand Arms, Reverse Buster, Chaos Dyson Sphere', () => {
  const read = (name, desc, type = 'Effect Monster') => parseActions({ name, type, desc }).effects.find((e) => e.trigger === 'damageStep');
  const sasuke = read('Sasuke Samurai #4', "If this card battles a monster, toss a coin and call heads or tails before damage calculation. If you call it right, destroy the opponent's monster with this effect.");
  assert.equal(sasuke.dsWhen, 'before');
  assert.deepEqual(sasuke.steps.map((s) => s.do), ['coin', 'move']);
  const ally = read('Ally of Justice Thousand Arms', 'If this card battles a non-LIGHT monster, destroy this card before damage calculation.');
  assert.deepEqual(ally.dsFoe, { notAttribute: 'LIGHT' });
  const buster = read('Reverse Buster', 'If this card attacked a face-down Defense Position monster, at the start of the Damage Step: You can destroy that face-down monster.');
  assert.equal(buster.dsRole, 'attacker');
  assert.deepEqual(buster.dsFoe, { faceDown: true, defense: true });
  const dyson = read('Number C9: Chaos Dyson Sphere', "At the start of the Damage Step, if this card battles an opponent's monster: You can attach that monster to this card as a face-up Xyz Material.", 'XYZ Monster');
  assert.equal(dyson.steps.at(-1).do, 'attach');
  assert.ok(dyson.steps.at(-1).pick.battled);
});

test('Attack rules: attack all once each, no attacks the turn you activate, Armor Exe', async () => {
  const { rulesOf, attackProblems, attacksAllowed } = await import('../shared/restrictions.js');
  const { turnLocksOf } = await import('../shared/turn-locks.js');
  const asura = mon('Asura Priest', 'ann', 'This card can attack all monsters your opponent controls once each.');
  const foe = mon('Foe', 'bob');
  const r = room();
  r.hostBoard.m1[1] = asura; r.guestBoard.m1[2] = foe;
  assert.equal(attacksAllowed(asura), 5);
  assert.deepEqual(attackProblems({ attacker: asura, attackerIndex: 1, target: foe, mine: r.hostBoard, theirs: r.guestBoard, turn: 3, duel: { turn: 3, attacks: [] } }), []);
  assert.equal(attackProblems({ attacker: asura, attackerIndex: 1, target: null, mine: r.hostBoard, theirs: r.guestBoard, turn: 3, duel: { turn: 3, attacks: [1] } }).length, 1, 'not directly after its first attack');
  assert.equal(attackProblems({ attacker: asura, attackerIndex: 1, target: foe, mine: r.hostBoard, theirs: r.guestBoard, turn: 3, duel: { turn: 3, attacks: [1], battled: { turn: 3, ids: [asura.id, foe.id] } } }).length, 1, 'not the same monster twice');
  assert.deepEqual(turnLocksOf({ name: 'Destiny HERO - Doom Lord', desc: 'You cannot declare an attack the turn you activate this effect.' }), [{ kind: 'noAttack', when: 'activate' }]);
  const locked = attackProblems({ attacker: asura, attackerIndex: 1, target: foe, mine: r.hostBoard, theirs: r.guestBoard, turn: 3, duel: { turn: 3, turnPlayer: 'ann', attacks: [], locks: [{ by: 'ann', turn: 3, kind: 'noAttack', source: 'Destiny HERO - Doom Lord' }] } });
  assert.equal(locked.length, 1);
  assert.equal(rulesOf({ id: 'exe', desc: 'This card cannot attack in the same turn it is Normal Summoned, Flip Summoned, or Special Summoned.' }).always.cannotAttackTurnSummoned, true);
});

test('Another monster Summoned: King Tiger Wanghu destroys a weak monster Summoned on either side', () => {
  const tiger = mon('King Tiger Wanghu', 'ann', 'When a monster(s) with 1400 or less ATK is Normal Summoned or Special Summoned: Destroy those monsters with 1400 or less ATK. This card must be face-up on the field to activate and to resolve this effect.', { atk: 1700 });
  const before = room();
  before.hostBoard.m1[1] = tiger;
  const weak = mon('Weak', 'bob', '', { atk: 1000 });
  before.guestBoard.hand = [weak];
  const after = structuredClone(before);
  after.guestBoard.hand = [];
  after.guestBoard.m1[3] = structuredClone(weak);
  const found = findTriggers(before, after, { me: 'ann', board: 'hostBoard' }).filter((t) => t.effect.trigger === 'otherSummoned');
  assert.equal(found.length, 1);
  assert.equal(found[0].self.battled.index, 3);
  const step = found[0].effect.steps[0];
  const options = candidates({ mine: after.hostBoard, theirs: after.guestBoard, step, self: found[0].self });
  const r = applyStep({ mine: after.hostBoard, theirs: after.guestBoard, step, picks: options, me: 'ann', opponent: 'bob', self: found[0].self });
  assert.equal(r.theirs.graveyard.length, 1);
  // A strong monster isn't watched.
  const strong = structuredClone(before);
  strong.guestBoard.hand = [];
  strong.guestBoard.m1[3] = { ...structuredClone(weak), atk: 2000 };
  assert.equal(findTriggers(before, strong, { me: 'ann', board: 'hostBoard' }).filter((t) => t.effect.trigger === 'otherSummoned').length, 0);
});

test('For each: Shield Worm mills one card of the opponent\'s Deck for each face-up Insect you control', () => {
  const desc = "When this card is Normal or Special Summoned: Change this card to Defense Position. Then, send 1 card from the top of your opponent's Deck to the Graveyard for each face-up Insect-Type monster you control.";
  const worm = mon('Shield Worm', 'ann', desc, { race: 'Insect' });
  const p = parseActions(worm);
  const mill = p.effects[0].steps.find((st) => st.do === 'millTheirs');
  assert.ok(mill && mill.per, 'a counted mill');
  const make = () => { const r = room(); r.hostBoard.m1[1] = worm; r.hostBoard.m1[2] = mon('Bug', 'ann', '', { race: 'Insect' }); return r; };
  const deck = () => ({ mainDeck: [1, 2, 3, 4].map((i) => ({ name: `Card ${i}`, id: 9100 + i })), extraDeck: [] });
  const r = make();
  applySpecial({ room: r, mine: deck(), theirs: deck(), username: 'ann', request: { name: 'Shield Worm', id: worm.id, mill: 2 } });
  assert.equal(r.guestBoard.graveyard.length, 2);
  assert.throws(() => applySpecial({ room: make(), mine: deck(), theirs: deck(), username: 'ann', request: { name: 'Shield Worm', id: worm.id, mill: 3 } }), /that many/);
});

test('Summon rules: Normal Set only, not from the Deck or Graveyard, and Normal Summons with a condition', async () => {
  const { rulesOf, summonProblems } = await import('../shared/restrictions.js');
  assert.equal(rulesOf({ id: 'ms4', desc: 'Cannot be Normal Summoned (but can be Normal Set).' }).always.noNormalSummon, true);
  assert.deepEqual(rulesOf({ id: 'asm', desc: 'Cannot be Special Summoned from the Deck or Graveyard.' }).always.cannotSpecialSummonFrom, ['deck', 'graveyard']);
  const chameleon = mon('Masked Chameleon', 'ann', 'Cannot be Normal Summoned if you control a Level 5 or higher monster.');
  const r = room();
  assert.equal(summonProblems(chameleon, { how: 'normal', boards: [r.hostBoard, r.guestBoard] }).length, 0);
  r.hostBoard.m1[1] = mon('Big', 'ann', '', { level: 6 });
  assert.equal(summonProblems(chameleon, { how: 'normal', boards: [r.hostBoard, r.guestBoard] }).length, 1);
  assert.equal(summonProblems(chameleon, { how: 'set', boards: [r.hostBoard, r.guestBoard] }).length, 0, 'a Set is fine');
});

test('Cloudian: "When you Normal Summon this card, place 1 Fog Counter on it for each Cloudian monster"', () => {
  const desc = 'When you Normal Summon this card, place 1 Fog Counter on it for each "Cloudian" monster on the field.';
  const cloud = mon('Cloudian - Altus', 'ann', desc);
  const p = parseActions(cloud);
  assert.equal(p.effects[0].trigger, 'summoned');
  const step = p.effects[0].steps[0];
  assert.equal(step.do, 'counter');
  const r = room();
  r.hostBoard.m1[1] = cloud; r.hostBoard.m1[2] = mon('Cloudian - Smoke Ball', 'ann'); r.guestBoard.m1[1] = mon('Cloudian - Poison Cloud', 'bob');
  const out = applyStep({ mine: r.hostBoard, theirs: r.guestBoard, step, picks: [], me: 'ann', opponent: 'bob', self: { zone: 'monsters', index: 1 } });
  assert.equal(out.mine.m1[1].counters, 3);
});

test('Blackwing - Silverwind: targets with DEF lower than this card\'s ATK', async () => {
  const { withCount } = await import('../shared/card-actions.js');
  const wind = mon('Blackwing - Silverwind the Ascendant', 'ann', "When this card is Synchro Summoned: You can target up to 2 face-up monsters on the field with DEF lower than this card's ATK; destroy those targets.", { atk: 2800, def: 3000, type: 'Synchro Effect Monster' });
  const p = parseActions(wind);
  const step0 = p.effects[0].steps.find((st) => st.pick && st.pick.belowSelf);
  assert.ok(step0, 'reads the limit');
  const r = room();
  r.hostBoard.m1[1] = wind;
  r.guestBoard.m1[1] = mon('Low', 'bob', '', { def: 1000 });
  r.guestBoard.m1[2] = mon('High', 'bob', '', { def: 2800 });
  const self = { side: 'mine', zone: 'monsters', index: 1, card: wind };
  const step = withCount(step0, r.hostBoard, [], 0, null, { theirs: r.guestBoard, self });
  const names = candidates({ mine: r.hostBoard, theirs: r.guestBoard, step, self }).map((c) => c.card.name);
  assert.deepEqual(names, ['Low']);
});

test('Black Whirlwind: a search with less ATK than the monster just Summoned', async () => {
  const { withCount } = await import('../shared/card-actions.js');
  const whirl = { name: 'Black Whirlwind', type: 'Continuous Spell', race: 'Continuous', id: 8801, exists: true, user: 'ann', desc: 'When a "Blackwing" monster is Normal Summoned to your field: You can add 1 "Blackwing" monster from your Deck to your hand with less ATK than that monster.' };
  const step0 = parseActions(whirl).effects[0].steps.find((st) => st.pick && st.pick.atkBelowBattled);
  assert.ok(step0);
  const r = room();
  r.hostBoard.st[1] = whirl;
  r.hostBoard.m1[2] = mon('Blackwing - Shura the Blue Flame', 'ann', '', { atk: 1800 });
  const deck = [mon('Blackwing - Bora the Spear', 'ann', '', { atk: 1700 }), mon('Blackwing - Gale the Whirlwind', 'ann', '', { atk: 1300 }), mon('Blackwing - Kalut the Moon Shadow', 'ann', '', { atk: 1400 })];
  deck[0].atk = 1800;
  const self = { side: 'mine', zone: 'spelltraps', index: 1, card: whirl, battled: { side: 'mine', zone: 'monsters', index: 2 } };
  const step = withCount(step0, r.hostBoard, [], 0, null, { theirs: r.guestBoard, self });
  const names = candidates({ mine: r.hostBoard, theirs: r.guestBoard, mainDeck: deck, step, self }).map((c) => c.card.name).sort();
  assert.deepEqual(names, ['Blackwing - Gale the Whirlwind', 'Blackwing - Kalut the Moon Shadow']);
});

test('Volcasaurus: no direct attack the turn its effect is used; Jowgen discards from its own hand', async () => {
  const { applyTurnRecord, turnLocksOf } = await import('../shared/turn-locks.js');
  const { attackProblems } = await import('../shared/restrictions.js');
  const desc = "Once per turn: You can detach 1 Xyz Material from this card to target 1 face-up monster your opponent controls; destroy it, and if you do, inflict damage to your opponent equal to that monster's original ATK. This card cannot attack your opponent directly during the turn you activate this effect.";
  assert.deepEqual(turnLocksOf({ name: 'Number 61: Volcasaurus', desc }), [{ kind: 'selfNoDirect', when: 'activate' }]);
  const volc = mon('Number 61: Volcasaurus', 'ann', desc, { type: 'XYZ Monster' });
  const r = room();
  r.hostBoard.m1[1] = volc;
  assert.equal(attackProblems({ attacker: { ...volc, noDirectTurn: 3 }, attackerIndex: 1, target: null, mine: r.hostBoard, theirs: r.guestBoard, turn: 3, duel: { turn: 3, attacks: [] } }).length, 1);
  assert.equal(attackProblems({ attacker: { ...volc, noDirectTurn: 3 }, attackerIndex: 1, target: null, mine: r.hostBoard, theirs: r.guestBoard, turn: 4, duel: { turn: 4, attacks: [] } }).length, 0);
  assert.equal(typeof applyTurnRecord, 'function');
  const jowgen = parseActions({ name: 'Jowgen the Spiritualist', type: 'Effect Monster', desc: 'You can discard 1 random card from your hand to the Graveyard; destroy all Special Summoned monsters on the field. Neither player can Special Summon monsters.' });
  assert.equal(jowgen.effects[0].steps[0].pick.side, 'mine');
  assert.equal(jowgen.effects[0].steps[0].pick.random, true);
});

test('Threatening Roar, Teva and Waboku: attack and battle locks for the turn', async () => {
  const { opponentLock, selfLock, lockModifiers, attackProblems } = await import('../shared/restrictions.js');
  const roar = parseActions({ name: 'Threatening Roar', type: 'Trap Card', race: 'Normal', desc: 'Your opponent cannot declare an attack this turn.' });
  assert.deepEqual(roar.effects[0].steps, [{ do: 'lockOpponent', kind: 'noAttack', when: 'thisTurn' }]);
  const duel = { turn: 5, turnPlayer: 'bob', locks: [opponentLock({ turn: 5, turnPlayer: 'bob' }, roar.effects[0].steps[0], { opponent: 'bob', source: 'Threatening Roar' })] };
  const r = room();
  const atk = mon('Attacker', 'bob', '');
  const problems = attackProblems({ attacker: atk, attackerIndex: 0, target: null, mine: r.guestBoard, theirs: r.hostBoard, turn: 5, duel });
  assert.deepEqual(problems, ['Threatening Roar stops you declaring an attack this turn.']);
  assert.equal(attackProblems({ attacker: atk, attackerIndex: 0, target: null, mine: r.guestBoard, theirs: r.hostBoard, turn: 6, duel: { ...duel, turn: 6 } }).length, 0);
  // Teva: on the opponent's next turn.
  const teva = parseActions({ name: 'Teva', type: 'Effect Monster', desc: 'When this card is Tribute Summoned successfully: Your opponent cannot declare an attack during his/her next turn.' });
  assert.equal(opponentLock({ turn: 5, turnPlayer: 'ann' }, teva.effects[0].steps[0], { opponent: 'bob', source: 'Teva' }).turn, 6);
  // Waboku: one effect, both locks; read as battle modifiers for the defending player.
  const wab = parseActions({ id: 77, name: 'Waboku', type: 'Trap Card', race: 'Normal', desc: "You take no battle damage from your opponent's monsters this turn. Your monsters cannot be destroyed by battle this turn." });
  assert.equal(wab.effects.length, 1);
  const locks = wab.effects[0].steps.map((st) => selfLock({ turn: 5 }, st, { me: 'ann', source: 'Waboku' }));
  assert.deepEqual(lockModifiers({ turn: 5, locks }, { attacker: 'bob', defender: 'ann' }), { noDamageDefender: true, safeDefender: true });
  assert.deepEqual(lockModifiers({ turn: 6, locks }, { attacker: 'bob', defender: 'ann' }), {});
  const kuriboh = parseActions({ name: 'Winged Kuriboh', type: 'Effect Monster', desc: 'If this card on the field is destroyed and sent to the GY: For the rest of this turn, you take no battle damage.' });
  assert.equal(kuriboh.effects[0].trigger, 'graveyard');
});

test("Gravekeeper's Ambusher: bottom of their Deck; flipped face-up and Scrap triggers", async () => {
  const amb = parseActions({ name: "Gravekeeper's Ambusher", type: 'Effect Monster', desc: "When this card is flipped face-up: You can target 1 card in your opponent's GY; place that target on the bottom of their Deck." });
  assert.equal(amb.effects[0].trigger, 'flip');
  assert.equal(amb.effects[0].steps[0].bottom, true);
  assert.equal(amb.effects[0].steps[0].pick.side, 'theirs');
  const scrap = parseActions({ name: 'Scrap Shark', type: 'Effect Monster', desc: 'If this card is destroyed by the effect of a "Scrap" card and sent to the Graveyard, you can send 1 "Scrap" monster from your Deck to the Graveyard.' });
  assert.equal(scrap.effects[0].trigger, 'graveyard');
  assert.equal(scrap.effects[0].cause, 'effect');
  const { settleReturns } = await import('../src/duelDecks.js');
  let stored = { mainDeck: [{ id: 1, name: 'A' }, { id: 2, name: 'B' }], extraDeck: [] };
  const roomIn = { host: 'ann', opponent: 'bob', hostBoard: { returning: [{ pile: 'mainDeck', card: { id: 9, name: 'Z' }, bottom: true }] }, guestBoard: {} };
  settleReturns(roomIn, () => stored, (u, s) => { stored = s; });
  assert.deepEqual(stored.mainDeck.map((c) => c.id), [1, 2, 9]);
});
