import test from 'node:test';
import assert from 'node:assert/strict';
import { applyRoomRules } from '../src/rules.js';

const blank = () => ({ card: { exists: false } });
const mk = (m = {}) => ({ m1: [null, 1, 2, 3, 4, 5].map((i) => (i && m[i]) || blank()), st: [null, 1, 2, 3, 4, 5, 6].map(blank), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000 });

test('Road Synchron: its Level goes up by 1 after it attacks, until the end of the turn', () => {
  const road = { id: 1, name: 'Road Synchron', type: 'Tuner Monster', level: 4, exists: true, user: 'a', desc: 'If this card attacks, at the end of the Damage Step: Increase its Level by 1 until the end of this turn.' };
  const duel = { turn: 3, turnPlayer: 'a', phase: 'battle', attacks: [] };
  const previous = { host: 'a', opponent: 'b', hostBoard: mk({ 1: road }), guestBoard: mk(), duel };
  const out = applyRoomRules(previous, { ...previous, duel: { ...duel, attacks: [1] } }, { writer: 'a' });
  const card = out.hostBoard.m1[1].card || out.hostBoard.m1[1];
  assert.equal(card.levelNow, 5);
  assert.equal(card.levelUntil, 3);
});

test('Goblin Attack Force: Defense after attacking, and locked until the End Phase of your next turn', () => {
  const goblin = { id: 2, name: 'Goblin Attack Force', type: 'Effect Monster', level: 4, exists: true, user: 'a', desc: 'If this card attacks, it is changed to Defense Position at the end of the Battle Phase, and its battle position cannot be changed until the End Phase of your next turn.' };
  const duel = { turn: 3, turnPlayer: 'a', phase: 'battle', attacks: [1] };
  const previous = { host: 'a', opponent: 'b', hostBoard: mk({ 1: goblin }), guestBoard: mk(), duel };
  const out = applyRoomRules(previous, { ...previous, duel: { ...duel, phase: 'main2' } }, { writer: 'a' });
  const card = out.hostBoard.m1[1].card || out.hostBoard.m1[1];
  assert.equal(card.defensePosition, true);
  assert.equal(card.positionLockUntil, 5);
});

import { parseActions, describeStep, needsProblem, ownNeedsProblem, applyStep } from '../shared/card-actions.js';

test('Bubbleman, Rahz and Emergency Provisions read their effects', () => {
  const bubble = parseActions({ name: 'Elemental HERO Bubbleman', type: 'Effect Monster', desc: 'If this is the only card in your hand, you can Special Summon it (from your hand). When this card is Summoned: You can draw 2 cards. You must control no other cards and have no cards in your hand to activate and to resolve this effect.' });
  assert.deepEqual(bubble.left, []);
  assert.equal(needsProblem(bubble.effects[0], { hand: [{ id: 1 }] }), null);
  assert.match(needsProblem(bubble.effects[0], { hand: [{ id: 1 }, { id: 2 }] }), /only card/);
  assert.match(ownNeedsProblem(bubble.effects[1], { hand: [{ id: 2 }], m1: [], st: [] }, { id: 1 }), /no cards in your hand/);
  const rahz = parseActions({ name: 'Field-Commander Rahz', type: 'Effect Monster', desc: 'When this card is Normal or Special Summoned: Choose 1 Level 4 or lower Warrior-Type monster from your Deck, except "Field-Commander Rahz", and place it on top of your Deck.' });
  assert.deepEqual(rahz.left, []);
  assert.deepEqual([rahz.effects[0].steps[0].to, rahz.effects[0].steps[0].top, rahz.effects[0].steps[0].pick.from[0]], ['deck', true, 'deck']);
  const prov = parseActions({ name: 'Emergency Provisions', type: 'Spell Card', race: 'Quick-Play', desc: 'Send any number of other Spell/Trap Cards you control to the Graveyard; gain 1000 LP for each card sent to the Graveyard this way.' });
  assert.deepEqual(prov.left, []);
  assert.equal(prov.effects[0].steps[1].per.moved, true);
  assert.equal(describeStep(parseActions({ name: 'X', type: 'Spell Card', race: 'Normal', desc: 'Discard any number of cards; draw 1 card for each card discarded.' }).effects[0].steps[0]), 'Discard any number of cards');
});

test('Senku goes to the graveyard in the End Phase of its Summon turn; Limit Reverse goes with a Defense Position target', () => {
  const senku = { id: 4, name: 'Majestic Mech - Senku', type: 'Effect Monster', level: 6, exists: true, user: 'a', summonedTurn: 3, desc: 'During the End Phase of the turn this card was Summoned: Send it to the Graveyard.' };
  const duel = { turn: 3, turnPlayer: 'a', phase: 'main2' };
  const previous = { host: 'a', opponent: 'b', hostBoard: mk({ 1: senku }), guestBoard: mk(), duel };
  const out = applyRoomRules(previous, { ...previous, duel: { ...duel, phase: 'end' } }, { writer: 'a' });
  const after = applyRoomRules(out, { ...out, duel: { ...out.duel, turn: 4, turnPlayer: 'b', phase: 'draw' } }, { writer: 'a' });
  assert.equal((after.hostBoard.m1[1].card || after.hostBoard.m1[1]).exists, false);
  assert.ok(after.hostBoard.graveyard.some((c) => c.name === 'Majestic Mech - Senku'));
  const target = { id: 5, name: 'Kuriboh', type: 'Effect Monster', exists: true, user: 'a', defensePosition: false };
  const limit = { id: 6, name: 'Limit Reverse', type: 'Trap Card', race: 'Continuous', exists: true, user: 'a', desc: 'If the target is changed to Defense Position, destroy it and this card.', equippedTo: { board: 'hostBoard', index: 1, id: 5, bond: true } };
  const board = { ...mk({ 1: target }), st: [null, limit, blank(), blank(), blank(), blank(), blank()] };
  const room = { host: 'a', opponent: 'b', hostBoard: board, guestBoard: mk(), duel: { turn: 3, turnPlayer: 'a', phase: 'main1' } };
  const turned = { ...room, hostBoard: { ...board, m1: [null, { ...target, defensePosition: true }, ...board.m1.slice(2)] } };
  const r = applyRoomRules(room, turned, { writer: 'a' });
  assert.deepEqual(r.hostBoard.graveyard.map((c) => c.name).sort(), ['Kuriboh', 'Limit Reverse']);
});

test('Thor, Felgrand, Red-Eyes Zombie Dragon and Yubel read their effects', () => {
  const thor = parseActions({ name: 'Thor', type: 'Synchro Monster', desc: '1 Tuner + 2+ non-Tuner monsters\nOnce per turn: You can negate the effects of all face-up monsters your opponent currently controls, until the end of this turn.' });
  assert.deepEqual(thor.left, []);
  assert.deepEqual([thor.effects[0].steps[0].do, thor.effects[0].steps[0].pick.all, thor.effects[0].steps[0].untilEndOfTurn], ['negate', true, true]);
  const zombie = parseActions({ name: 'Red-Eyes Zombie Dragon', type: 'Effect Monster', desc: 'When this card destroys a Zombie monster by battle and sends it to the GY: You can Special Summon that Zombie monster.' });
  assert.equal(zombie.effects[0].trigger, 'battleKill');
  assert.equal(zombie.effects[0].battledRace, 'Zombie');
  assert.equal(zombie.effects[0].steps[0].pick.battled, true);
  const yubel = parseActions({ name: 'Yubel', type: 'Effect Monster', desc: 'When this card is destroyed, except by its own effect: Its owner can Special Summon 1 "Yubel - Terror Incarnate" from their hand, Deck, or Graveyard.' });
  assert.deepEqual(yubel.left, []);
  const flip = parseActions({ name: 'X', type: 'Effect Monster', desc: 'When this card is flipped face-up: You can draw 1 card.' });
  assert.equal(flip.effects[0].whenText, 'when this card is flipped face-up');
});

test('Banishing locks: Kycoo stops the opponent banishing from graveyards, not its controller', async () => {
  const { applyStep, banishCostProblem } = await import('../shared/card-actions.js');
  const slot = () => ({ card: { exists: false } });
  const b = (m = {}, gy = []) => ({ m1: [null, 1, 2, 3, 4, 5].map((i) => (i && m[i]) || slot()), st: [null, 1, 2, 3, 4, 5, 6].map(slot), hand: [], graveyard: gy, banishedZone: [] });
  const kycoo = { id: 9, name: 'Kycoo the Ghost Destroyer', type: 'Effect Monster', exists: true, desc: "Your opponent cannot banish cards from either player's Graveyard." };
  const step = { do: 'move', to: 'banished', pick: { from: ['graveyard'], side: 'mine', filter: {}, n: 1 } };
  let gy = [{ id: 3, name: 'Sangan' }];
  const blocked = applyStep({ mine: b({}, gy), theirs: b({ 1: kycoo }), step, picks: [{ side: 'mine', zone: 'graveyard', index: 0, card: gy[0] }], me: 'a', opponent: 'b', turn: 2 });
  assert.equal(blocked.mine.graveyard.length, 1);
  gy = [{ id: 3, name: 'Sangan' }];
  const own = applyStep({ mine: b({ 1: kycoo }, gy), theirs: b(), step, picks: [{ side: 'mine', zone: 'graveyard', index: 0, card: gy[0] }], me: 'a', opponent: 'b', turn: 2 });
  assert.equal(own.mine.banishedZone.length, 1);
  const cost = parseActions({ name: 'X', type: 'Spell Card', race: 'Normal', desc: 'Banish 1 monster from your Graveyard; draw 1 card.' }).effects[0];
  assert.match(banishCostProblem(cost, b(), b({ 1: kycoo })), /Kycoo/);
});

test("Rainbow Dragon can't use its effects the turn it's Special Summoned", () => {
  const card = { name: 'Rainbow Dragon', type: 'Effect Monster', desc: 'Cannot be Normal Summoned/Set. This card cannot activate the following effects the turn it is Special Summoned. (Quick Effect): You can draw 1 card.' };
  const p = parseActions(card);
  assert.equal(p.effects[0].ownNeeds.notSpecialTurn, true);
  assert.match(ownNeedsProblem(p.effects[0], { hand: [], m1: [], st: [] }, { ...card, specialSummoned: true, summonedTurn: 5 }, { turn: 5 }), /Special Summoned/);
  assert.equal(ownNeedsProblem(p.effects[0], { hand: [], m1: [], st: [] }, { ...card, specialSummoned: true, summonedTurn: 4 }, { turn: 5 }), null);
});

test('Interdimensional Matter Transporter: the banished monster comes back in the End Phase, in its position', async () => {
  const { applyStep } = await import('../shared/card-actions.js');
  const { applyComeBackRule } = await import('../shared/revivals.js');
  const p = parseActions({ name: 'Interdimensional Matter Transporter', type: 'Spell Card', race: 'Quick-Play', desc: 'Target 1 face-up monster you control; banish it, and during the End Phase of this turn, return it to the field.' });
  const step = p.effects[0].steps[0];
  const slot = () => ({ card: { exists: false } });
  const mon = { id: 7, name: 'Sangan', type: 'Effect Monster', exists: true, user: 'a', defensePosition: true };
  const mine = { m1: [null, mon, slot(), slot(), slot(), slot()], st: [null, 1, 2, 3, 4, 5, 6].map(slot), hand: [], graveyard: [], banishedZone: [] };
  const theirs = { m1: [null, 1, 2, 3, 4, 5].map(slot), st: [null, 1, 2, 3, 4, 5, 6].map(slot), hand: [], graveyard: [], banishedZone: [] };
  const r = applyStep({ mine, theirs, step, picks: [{ side: 'mine', zone: 'monsters', index: 1, card: mon }], me: 'a', opponent: 'b', turn: 3 });
  assert.equal(r.mine.banishedZone[0].comesBack.position, 'defense');
  const room = { host: 'a', opponent: 'b', hostBoard: r.mine, guestBoard: r.theirs, duel: { turn: 3, turnPlayer: 'a', phase: 'end', log: [] } };
  const back = applyComeBackRule(room, room);
  assert.equal(back.hostBoard.m1.find((c) => c && c.id === 7).defensePosition, true);
});

test('"LIGHT or DARK" filters and damage to a target\'s controller', async () => {
  const { parseWhich } = await import('../shared/card-actions.js');
  assert.deepEqual(parseWhich('1 Level 4 or lower LIGHT or DARK monster').filter.anyOf, [{ attribute: 'LIGHT' }, { attribute: 'DARK' }]);
  const p = parseActions({ name: 'X', type: 'Spell Card', race: 'Normal', desc: 'Target 1 monster your opponent controls; destroy that target, and if you do, inflict 500 damage to its controller.' });
  assert.deepEqual(p.left, []);
  assert.deepEqual(p.effects[0].steps[1], { do: 'lp', who: 'opponent', amount: -500, ifDone: true });
});

test("Fiendish Chain's monster is free once the Chain leaves the field", () => {
  const slot = () => ({ card: { exists: false } });
  const target = { id: 5, name: 'Sangan', type: 'Effect Monster', exists: true, user: 'b', negated: true, chainNegated: true, chainedNoAttack: 'Fiendish Chain' };
  const chain = { id: 6, name: 'Fiendish Chain', type: 'Trap Card', race: 'Continuous', exists: true, user: 'a', desc: '', equippedTo: { board: 'guestBoard', index: 1, id: 5 } };
  const host = { m1: [null, 1, 2, 3, 4, 5].map(slot), st: [null, chain, slot(), slot(), slot(), slot(), slot()], hand: [], graveyard: [], banishedZone: [] };
  const guest = { m1: [null, target, slot(), slot(), slot(), slot()], st: [null, 1, 2, 3, 4, 5, 6].map(slot), hand: [], graveyard: [], banishedZone: [] };
  const room = { host: 'a', opponent: 'b', hostBoard: host, guestBoard: guest, duel: { turn: 3, turnPlayer: 'a', phase: 'main1' } };
  const kept = applyRoomRules(room, room, { writer: 'a' });
  assert.equal(kept.guestBoard.m1[1].chainedNoAttack, 'Fiendish Chain');
  const gone = { ...room, hostBoard: { ...host, st: [null, slot(), slot(), slot(), slot(), slot(), slot()], graveyard: [{ ...chain, exists: false }] } };
  const freed = applyRoomRules(room, gone, { writer: 'a' });
  assert.equal(freed.guestBoard.m1[1].chainedNoAttack, undefined);
  assert.equal(freed.guestBoard.m1[1].negated, undefined);
});

test('Bad Reaction to Simochi turns the opponent\'s LP gains into damage', async () => {
  const { lpChange } = await import('../shared/card-actions.js');
  const simochi = { id: 8, name: 'Bad Reaction to Simochi', type: 'Trap Card', race: 'Continuous', exists: true, desc: 'While this card is face-up on the field, any effect that would make your opponent gain Life Points inflicts the same amount of damage instead.' };
  const withIt = { m1: [], st: [null, simochi] };
  assert.equal(lpChange(1000, 'mine', { mine: { m1: [], st: [] }, theirs: withIt }), -1000);
  assert.equal(lpChange(1000, 'theirs', { mine: { m1: [], st: [] }, theirs: withIt }), 1000);
  assert.equal(lpChange(-500, 'mine', { mine: { m1: [], st: [] }, theirs: withIt }), -500);
});

test('A bare quoted name is that card; an archetype is followed by its kind', async () => {
  const A = await import('../shared/card-actions.js');
  const poly = A.parseWhich('1 "Polymerization"').filter;
  assert.equal(A.matchesFilter({ name: 'Polymerization', type: 'Spell Card' }, poly), true);
  assert.equal(A.matchesFilter({ name: 'Super Polymerization', type: 'Spell Card' }, poly), false);
  const hero = A.parseWhich('1 "HERO" monster').filter;
  assert.equal(A.matchesFilter({ name: 'Elemental HERO Neos', type: 'Normal Monster' }, hero), true);
  const synchron = A.parseWhich('1 "Synchron" Tuner').filter;
  assert.equal(!!synchron.exactName, false);
});

test('The duel log says when a card misses the timing', async () => {
  const { applyMissedTimingNotes } = await import('../src/rules.js');
  const frog = { id: 46239604, name: 'Dupe Frog', type: 'Effect Monster', exists: true, user: 'yugi',
    desc: 'This card\'s name becomes "Des Frog" while it is on the field. Monsters your opponent controls cannot target monsters for attacks, except this one. When this card is sent from the field to the Graveyard: You can add 1 "Frog" monster from your Deck or Graveyard to your hand, except "Dupe Frog".' };
  const empty = () => ({ card: { exists: false } });
  const board = (m1, graveyard) => ({ m1, st: [empty(), empty(), empty(), empty(), empty(), empty(), empty()], graveyard, hand: [], banishedZone: [], deckCount: 30 });
  const before = { duel: { turn: 4, log: [] }, hostBoard: board([empty(), frog, empty(), empty(), empty(), empty()], []), guestBoard: board([empty(), empty(), empty(), empty(), empty(), empty()], []) };
  const after = { ...before, duel: { ...before.duel, missedTiming: { ids: [frog.id], at: 1 } }, hostBoard: board([empty(), empty(), empty(), empty(), empty(), empty()], [{ ...frog }]) };
  const out = applyMissedTimingNotes(before, after);
  assert.deepEqual(out.duel.log.map((l) => l.text), ['Dupe Frog missed the timing: it was sent as a cost, so its "When" effect can\'t activate.']);
  // Destroyed by a card effect (no cost mark): no note, the effect is offered.
  const destroyed = { ...after, duel: { ...before.duel } };
  assert.equal(applyMissedTimingNotes(before, destroyed).duel.log.length, 0);
});

test('A soft once-per-turn use is let go when that card leaves the field (Swap Frog loop)', async () => {
  const { applySoftLimitReset } = await import('../src/rules.js');
  const empty = () => ({ card: { exists: false } });
  const frog = { id: 9126351, name: 'Swap Frog', exists: true };
  const m1 = (c) => [empty(), empty(), empty(), c || empty(), empty(), empty()];
  const used = [{ by: 'yugi', key: 'Swap Frog#2@monsters:3', turn: 5 }, { by: 'yugi', key: 'Pot of Greed#1', turn: 5 }];
  const before = { host: 'yugi', opponent: 'friend', duel: { turn: 5, used }, hostBoard: { m1: m1(frog) }, guestBoard: { m1: m1() } };
  // Still on the field: kept.
  assert.equal(applySoftLimitReset(before, { ...before }).duel.used.length, 2);
  // Returned to the hand: its use is gone, the hard one stays.
  const back = applySoftLimitReset(before, { ...before, hostBoard: { m1: m1() } });
  assert.deepEqual(back.duel.used.map((u) => u.key), ['Pot of Greed#1']);
});

test('Number 96: Dark Mist halves the other monster\'s ATK and gains it, once per battle', async () => {
  const { findBattleTricks, useBattleTrick } = await import('../shared/battle-tricks.js');
  const empty = () => ({ card: { exists: false } });
  const mist = { id: 1, name: 'Number 96: Dark Mist', type: 'XYZ Monster', frameType: 'xyz', atk: 100, def: 1000, exists: true, user: 'yugi', xyzMaterials: [{ id: 5, name: 'Ronintoadin', user: 'yugi' }] };
  const neos = { id: 2, name: 'Elemental HERO Neos Alius', type: 'Effect Monster', atk: 1900, def: 1300, exists: true, user: 'friend' };
  const board = (m) => ({ m1: [empty(), m, empty(), empty(), empty(), empty()], st: [empty(), empty(), empty(), empty(), empty(), empty(), empty()], hand: [], graveyard: [] });
  const room = { host: 'yugi', opponent: 'friend', duel: { turn: 3, pendingAttack: { by: 'yugi', status: 'damageStep', attackerIndex: 1, attackerId: 1, targetIndex: 1, targetId: 2 } }, hostBoard: board(mist), guestBoard: board(neos) };
  const options = findBattleTricks(room, 'attacker');
  const own = options.find((o) => o.from === 'field');
  assert.ok(own, 'Dark Mist is offered');
  const r = useBattleTrick(room, 'attacker', own, 'yugi');
  assert.equal(r.writes['hostBoard.m1'][1].gained.atk, 950);
  assert.equal(r.writes['guestBoard.m1'][1].gained.atk, -950);
  assert.equal(r.writes['hostBoard.m1'][1].xyzMaterials.length, 0);
  assert.equal(r.board.graveyard.at(-1).name, 'Ronintoadin');
  const after = { ...room, hostBoard: { ...room.hostBoard, m1: r.writes['hostBoard.m1'] }, guestBoard: { ...room.guestBoard, m1: r.writes['guestBoard.m1'] }, duel: { ...room.duel, pendingAttack: { ...room.duel.pendingAttack, ownEffectsUsed: [1] } } };
  assert.equal(findBattleTricks(after, 'attacker').some((o) => o.from === 'field'), false);
});

test('card effects round: choices, non-Effect, procedures, changed ATK', async () => {
  const A = await import('../shared/card-actions.js');
  const emeral = { id: 1, name: 'Daigusto Emeral', type: 'XYZ Monster', frameType: 'xyz', desc: '2 Level 4 monsters\nOnce per turn: You can detach 1 material from this card, then activate 1 of these effects.\n● Target 3 monsters in your GY; shuffle all 3 into the Deck, then draw 1 card.\n● Target 1 non-Effect Monster in your GY; Special Summon that target.' };
  const p = A.parseActions(emeral);
  assert.equal(p.effects.length, 2);
  assert.deepEqual(p.left, []);
  const pick = p.effects[1].steps.find((s) => s.pick && s.pick.from.includes('graveyard')).pick;
  assert.equal(A.matchesFilter({ name: 'Blue-Eyes White Dragon', type: 'Normal Monster', frameType: 'normal' }, pick.filter), true);
  assert.equal(A.matchesFilter({ name: 'Effect Veiler', type: 'Tuner Monster', frameType: 'effect' }, pick.filter), false);
  const ouro = { id: 2, name: 'Evilswarm Ouroboros', type: 'XYZ Monster', frameType: 'xyz', desc: '3 Level 4 monsters\nOnce per turn: You can detach 1 Xyz Material from this card, then activate 1 of these effects. Each effect can only be used once while this card is face-up on the field.\n● Target 1 card your opponent controls; return that target to the hand.\n● Send 1 random card from your opponent\'s hand to the Graveyard.\n● Target 1 card in your opponent\'s Graveyard; banish that target.' };
  const o = A.parseActions(ouro);
  assert.deepEqual(o.effects.map((e) => e.whileUp), ['each:0', 'each:1', 'each:2']);
  assert.ok(o.effects[1].steps.some((s) => s.pick && s.pick.random));
  const self = { zone: 'monsters', index: 1, id: 2, card: { ...ouro, exists: true } };
  const board = { m1: [null, { ...ouro, exists: true }, null, null, null, null] };
  const marked = A.markWhileUp(board, o.effects[0], self);
  const used = { ...self, card: marked.list[1] };
  assert.equal(A.usedWhileUp(o.effects[0], used), true);
  assert.equal(A.usedWhileUp(o.effects[1], used), false);
  const jelly = { id: 3, name: 'Thousand-Eyes Jellyfish', type: 'Effect Monster', desc: 'This card cannot be Normal Summoned or Set. This card cannot be Special Summoned except by Tributing 1 "Ocean\'s Keeper". Your opponent must play with their hand revealed.' };
  const j = A.parseActions(jelly).effects[0];
  assert.deepEqual(j.from, ['hand']);
  assert.equal(j.steps.at(-1).to, 'field');
  const ragna = A.parseActions({ id: 4, name: 'Number 103: Ragnazero', type: 'XYZ Monster', frameType: 'xyz', desc: '2 Level 4 monsters\nOnce per turn, during either player\'s turn: You can detach 1 Xyz Material from this card, then target 1 face-up Attack Position monster your opponent controls, whose current ATK is different from its original ATK; destroy it, and if you do, draw 1 card.' });
  assert.deepEqual(ragna.left, []);
  assert.ok(ragna.effects[0].steps.some((s) => s.pick && s.pick.filter.atkChanged));
  assert.equal(A.matchesFilter({ type: 'Effect Monster', atk: 1000, gained: { atk: 500 } }, { kind: 'monster', atkChanged: true }), true);
  assert.equal(A.matchesFilter({ type: 'Effect Monster', atk: 1000 }, { kind: 'monster', atkChanged: true }), false);
});

test('more negating cards: Majestic Star Dragon destroys all their cards; Maryokutai only in their turn', async () => {
  const R = await import('../shared/activation-responses.js');
  const e = () => ({ card: { exists: false } });
  const majestic = { id: 10, name: 'Majestic Star Dragon', type: 'Synchro Monster', exists: true, user: 'yugi' };
  const theirs = { m1: [e(), { id: 20, name: 'Dark Magician', type: 'Normal Monster', exists: true, user: 'kaiba' }, e(), e(), e(), e()], st: [e(), { id: 21, name: 'Mirror Force', type: 'Trap Card', exists: true, set: true, user: 'kaiba' }, { id: 22, name: 'Dark Hole', type: 'Spell Card', exists: true, user: 'kaiba' }, e(), e(), e(), e()], graveyard: [], hand: [] };
  const mine = { m1: [e(), majestic, e(), e(), e(), e()], st: [e(), e(), e(), e(), e(), e(), e()], graveyard: [], hand: [] };
  const pending = { by: 'kaiba', board: 'guestBoard', kind: 'spell', name: 'Dark Hole', id: 22, zone: 'spelltraps', index: 2, at: 1, turn: 3 };
  const duel = { turn: 3, turnPlayer: 'kaiba', phase: 'main1' };
  const options = R.findActivationResponses({ board: mine, duel, pending, room: { host: 'yugi', opponent: 'kaiba', hostBoard: mine, guestBoard: theirs, duel } });
  const option = options.find((o) => o.card.name === 'Majestic Star Dragon');
  assert.ok(option);
  const r = R.applyActivationResponse({ option, responder: mine, activator: theirs, pending, names: { responder: 'yugi', activator: 'kaiba' } });
  assert.equal(r.negated, true);
  assert.equal(r.activator.m1.filter((s) => (s.card || s).exists).length, 0);
  assert.equal(r.activator.st.filter((s) => (s.card || s).exists).length, 0);
  assert.equal(r.responder.m1[1].card ? r.responder.m1[1].card.exists : r.responder.m1[1].exists, false);
  const maryo = { ...mine, m1: [e(), { id: 11, name: 'Maryokutai', type: 'Effect Monster', exists: true, user: 'yugi' }, e(), e(), e(), e()] };
  const mine3 = { turn: 3, turnPlayer: 'yugi', phase: 'main1' };
  assert.equal(R.findActivationResponses({ board: maryo, duel: mine3, pending, room: null }).some((o) => o.card.name === 'Maryokutai'), false);
  assert.equal(R.findActivationResponses({ board: maryo, duel, pending, room: null }).some((o) => o.card.name === 'Maryokutai'), true);
});

test('older trigger wording, Silent Abyss, and the Cloudians destroyed in Defense Position', async () => {
  const A = await import('../shared/card-actions.js');
  const { applyRoomRules } = await import('../src/rules.js');
  const flip = A.parseActions({ id: 1, name: 'Karakuri Ninja', type: 'Effect Monster', desc: 'When this card is flipped face-up, select 1 face-up monster on the field, and send it to the Graveyard.' });
  assert.equal(flip.effects[0].whenText, 'when this card is flipped face-up');
  const lady = A.parseActions({ id: 2, name: 'Skull-Mark Ladybug', type: 'Effect Monster', desc: 'When this card is sent to the Graveyard, increase your Life Points by 1000 points.' });
  assert.deepEqual(lady.left, []);
  assert.equal(lady.effects[0].trigger, 'graveyard');
  const abyss = A.parseActions({ id: 4, name: 'Silent Abyss', type: 'Effect Monster', desc: 'When this card is destroyed by battle and sent to the Graveyard, destroy all face-down and non-WATER monsters.' });
  const e = () => ({ card: { exists: false } });
  const mk = (id, attribute, set) => ({ id, name: `M${id}`, type: 'Effect Monster', attribute, exists: true, set, user: 'a' });
  const mine = { m1: [e(), mk(11, 'WATER', false), mk(12, 'FIRE', false), mk(13, 'WATER', true), e(), e()], st: [], hand: [], graveyard: [] };
  const theirs = { m1: [e(), mk(14, 'WATER', false), mk(15, 'DARK', false), e(), e(), e()], st: [], hand: [], graveyard: [] };
  assert.deepEqual(A.candidates({ mine, theirs, step: abyss.effects[0].steps[0] }).map((o) => o.card.id).sort(), [12, 13, 15]);
  const cloud = { id: 20, name: 'Cloudian - Storm Dragon', type: 'Effect Monster', desc: 'This card cannot be destroyed by battle. If this card is in face-up Defense Position, destroy it.', exists: true, user: 'ann' };
  const board = () => ({ m1: [e(), e(), e(), e(), e(), e()], st: [e(), e(), e(), e(), e(), e(), e()], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000 });
  const host = board(); host.m1[1] = { ...cloud };
  const before = { host: 'ann', opponent: 'bob', hostBoard: host, guestBoard: board(), duel: { startedAt: 1, turn: 3, turnPlayer: 'ann', phase: 'main1', log: [] } };
  const next = structuredClone(before); next.hostBoard.m1[1] = { ...cloud, defensePosition: true };
  const r = applyRoomRules(before, next);
  assert.equal((r.hostBoard.m1[1].card || r.hostBoard.m1[1]).exists, false);
  assert.equal(r.hostBoard.graveyard.at(-1).name, 'Cloudian - Storm Dragon');
  assert.ok(r.duel.log.some((l) => /Cloudian - Storm Dragon was destroyed: it was in face-up Defense Position/.test(l.text)));
  // Set face-down in Defense Position: it stays.
  const set = structuredClone(before); set.hostBoard.m1[1] = { ...cloud, defensePosition: true, set: true };
  assert.equal(applyRoomRules(before, set).hostBoard.m1[1].exists, true);
});
