import test from 'node:test';
import assert from 'node:assert/strict';
import { boardNeedsOf, boardNeedsProblem, parseActions } from '../shared/card-actions.js';

const monster = (name, race = 'Fairy') => ({ id: name, name, type: 'Effect Monster', race });
const check = (head, mine) => boardNeedsProblem({ boardNeeds: boardNeedsOf(head) }, mine, {}, null);

test('"If you have exactly 4 Fairy monsters in your GY" counts the graveyard', () => {
  const head = 'If you have exactly 4 Fairy monsters in your GY';
  assert.match(check(head, { graveyard: ['a', 'b', 'c'].map((n) => monster(n)) }), /exactly 4 Fairy monsters in your graveyard to use this effect \(you have 3\)/);
  assert.equal(check(head, { graveyard: ['a', 'b', 'c', 'd'].map((n) => monster(n)) }), null);
  assert.match(check(head, { graveyard: ['a', 'b', 'c', 'd', 'e'].map((n) => monster(n)) }), /you have 5/);
  // Other Types don't count.
  assert.match(check(head, { graveyard: [...['a', 'b', 'c'].map((n) => monster(n)), monster('d', 'Dragon')] }), /you have 3/);
});

test('"N or more ... with different names", "no monsters", banished and LP conditions', () => {
  const laval = (n) => ({ id: n + Math.random(), name: n, type: 'Effect Monster', race: 'Pyro' });
  const head = 'If you have 3 or more "Laval" monsters with different names in your Graveyard';
  assert.match(check(head, { graveyard: [laval('Laval A'), laval('Laval A'), laval('Laval B')] }), /you have 2/);
  assert.equal(check(head, { graveyard: [laval('Laval A'), laval('Laval B'), laval('Laval C')] }), null);
  assert.match(check('If you have no monsters in your Graveyard', { graveyard: [monster('a')] }), /no monsters in your graveyard/);
  assert.equal(check('If you have no monsters in your Graveyard', { graveyard: [] }), null);
  const fish = 'If you have 3 or more banished Fish, Sea Serpent, or Aqua-Type monsters';
  assert.match(check(fish, { banishedZone: [monster('x', 'Fish')] }), /banished/);
  assert.equal(check(fish, { banishedZone: [monster('x', 'Fish'), monster('y', 'Aqua'), monster('z', 'Sea Serpent')] }), null);
  assert.match(check('If you have 2000 LP or less', { lifePoints: 2500 }), /2000 or less/);
  assert.equal(check('If you have 2000 LP or less', { lifePoints: 2000 }), null);
});

test('Archlord Kristya keeps its condition on its Summon from the hand', () => {
  const kristya = { name: 'Archlord Kristya', type: 'Effect Monster', race: 'Fairy', desc: 'If you have exactly 4 Fairy monsters in your GY, you can Special Summon this card (from your hand). If Summoned this way: Target 1 Fairy monster in your GY; add that target to your hand. Neither player can Special Summon monsters. If this face-up card would be sent from the field to the GY, place it on top of the Deck, instead.' };
  const p = parseActions(kristya);
  const own = p.effects.find((e) => (e.from || []).includes('hand'));
  assert.ok(own && own.boardNeeds, 'the Summon from the hand has its condition');
  assert.ok(!p.effects.some((e) => e.note), 'nothing kept back as a note');
});

import { attackCosts, attackCostProblem } from '../shared/lasting-rules.js';
test('a Toon pays its own 500 LP to declare an attack', () => {
  const toon = { name: 'Toon Mermaid', desc: 'Cannot attack the turn it is Summoned. You must pay 500 LP to declare an attack with this monster.' };
  const costs = attackCosts({ mine: { m1: [] }, theirs: { m1: [] }, attacker: toon });
  assert.deepEqual(costs, [{ lp: 500, source: 'Toon Mermaid' }]);
  assert.match(attackCostProblem(costs, { lifePoints: 400 }), /500 LP/);
  assert.deepEqual(attackCosts({ mine: { m1: [] }, theirs: { m1: [] }, attacker: { name: 'Plain', desc: 'A dragon.' } }), []);
});

import { lastingExtraNormal } from '../shared/lasting-rules.js';
test('Constellar Leonis gives one more Normal Summon, for a "Constellar" monster, while face-up', () => {
  const leonis = { name: 'Constellar Leonis', type: 'Effect Monster', exists: true, desc: 'During your Main Phase, you can Normal Summon 1 "Constellar" monster in addition to your Normal Summon/Set.' };
  const room = { hostBoard: { m1: [null, leonis], st: [] }, guestBoard: { m1: [], st: [] } };
  const pollux = { name: 'Constellar Pollux', type: 'Effect Monster' };
  assert.equal(lastingExtraNormal(room, 'hostBoard', pollux), true);
  assert.equal(lastingExtraNormal(room, 'hostBoard', { name: 'Other', type: 'Effect Monster' }), false);
  assert.equal(lastingExtraNormal(room, 'guestBoard', pollux), false, "not for the opponent");
  assert.equal(lastingExtraNormal(room, 'hostBoard', pollux, true), false, 'a Summon, not a Set');
  room.hostBoard.m1[1] = { ...leonis, set: true };
  assert.equal(lastingExtraNormal(room, 'hostBoard', pollux), false, 'only while face-up');
});

import { ownNeedsProblem } from '../shared/card-actions.js';
test('Cup of Ace tosses a coin: Heads draws for you, Tails for your opponent', () => {
  const p = parseActions({ name: 'Cup of Ace', type: 'Spell Card', race: 'Normal', desc: 'Toss a coin:\n● Heads: Draw 2 cards.\n● Tails: Your opponent draws 2 cards.' });
  assert.equal(p.effects.length, 1, 'one effect, not a free pick of either bullet');
  assert.deepEqual(p.effects[0].steps.map((s) => [s.do, !!s.coinRight, !!s.coinWrong]), [['coin', false, false], ['draw', true, false], ['drawTheirs', false, true]]);
});
test('Destiny HERO - Defender only works in face-up Defense Position', () => {
  const card = { id: 7, name: 'Destiny HERO - Defender', type: 'Effect Monster', desc: "During each of your opponent's Standby Phases: Your opponent draws 1 card. This card must be in face-up Defense Position to activate and to resolve this effect." };
  const effect = parseActions(card).effects[0];
  const on = (extra) => ({ m1: [null, { ...card, exists: true, ...extra }] });
  assert.match(ownNeedsProblem(effect, on({ defensePosition: false }), card), /face-up Defense Position/);
  assert.match(ownNeedsProblem(effect, on({ defensePosition: true, set: true }), card), /face-up Defense Position/);
  assert.equal(ownNeedsProblem(effect, on({ defensePosition: true }), card), null);
});

import { usedAlready, applyStep } from '../shared/card-actions.js';
test('Level up and down, and "up to twice per turn"', () => {
  const fairy = { id: 3, name: 'Little Fairy', type: 'Effect Monster', level: 3, desc: "Up to twice per turn: You can send 1 card from your hand to the Graveyard; increase this card's Level by 1." };
  const effect = parseActions(fairy).effects[0];
  assert.deepEqual(effect.steps.at(-1), { do: 'level', pick: effect.steps.at(-1).pick, by: 1 });
  const used = (n) => ({ turn: 4, used: Array.from({ length: n }, () => ({ by: 'ann', key: `Little Fairy#0@monsters:1`, turn: 4 })) });
  const self = { zone: 'monsters', index: 1 };
  assert.equal(usedAlready(used(1), 'ann', fairy, effect, self), false, 'once is fine');
  assert.equal(usedAlready(used(2), 'ann', fairy, effect, self), true, 'not a third time');
  const board = { m1: [null, { ...fairy, exists: true }], st: [], hand: [], graveyard: [] };
  const r = applyStep({ mine: board, theirs: { m1: [], st: [] }, step: effect.steps.at(-1), picks: [{ side: 'mine', zone: 'monsters', index: 1, card: board.m1[1] }], turn: 4 });
  assert.equal(r.mine.m1[1].levelNow, 4);
  const seed = parseActions({ name: 'Mystic Macrocarpa Seed', type: 'Effect Monster', desc: 'You can target 1 EARTH monster on the field; reduce its Level by 1. You can use the effect of "Mystic Macrocarpa Seed" up to twice per turn.' }).effects[0];
  assert.equal(seed.limit.times, 2);
  assert.equal(seed.steps[0].by, -1);
});

test('"and control no monsters", "at least 1", and "Normal or Special Summoned this turn"', () => {
  const gardestrike = boardNeedsOf('If you have 2 or more "X-Saber" monsters in your Graveyard and control no monsters');
  assert.equal(gardestrike.length, 2);
  const saber = (n) => ({ id: n, name: `XX-Saber ${n}`, type: 'Effect Monster' });
  assert.equal(boardNeedsProblem({ boardNeeds: gardestrike }, { graveyard: [saber(1), saber(2)], m1: [] }, {}, null), null);
  assert.match(boardNeedsProblem({ boardNeeds: gardestrike }, { graveyard: [saber(1), saber(2)], m1: [null, { ...saber(3), exists: true }] }, {}, null), /no monsters/);
  assert.deepEqual(boardNeedsOf('If you control at least 1 face-up monster and have no monsters in your Graveyard').map((n) => n.min || (n.none && 'none')), [1, 'none']);
  const dmoc = parseActions({ name: 'Dark Magician of Chaos', type: 'Effect Monster', desc: 'During the End Phase, if this card was Normal or Special Summoned this turn: You can target 1 Spell in your GY; add it to your hand.' }).effects[0];
  assert.equal(dmoc.trigger, 'phase');
  assert.equal(dmoc.summonedThisTurn, true);
  assert.equal(dmoc.note, null);
});

import { contactFusion, contactMaterials } from '../shared/extra-summon.js';
test('Contact Fusion: the named materials on your field, banished or shuffled into the Deck', () => {
  const cannon = { name: 'XYZ-Dragon Cannon', type: 'Fusion Monster', desc: '"X-Head Cannon" + "Y-Dragon Head" + "Z-Metal Tank"\nMust first be Special Summoned (from your Extra Deck) by banishing the above cards you control. (You do not use "Polymerization".)' };
  const m = (name, extra = {}) => ({ name, type: 'Effect Monster', exists: true, ...extra });
  assert.equal(contactFusion(cannon).how, 'banish');
  assert.deepEqual(contactMaterials(cannon, { m1: [null, m('X-Head Cannon'), m('Y-Dragon Head'), null, m('Z-Metal Tank')] }).picks, [1, 2, 4]);
  assert.match(contactMaterials(cannon, { m1: [null, m('X-Head Cannon'), m('Y-Dragon Head'), m('Z-Metal Tank', { set: true })] }).missing, /Z-Metal Tank/, 'face-down ones do not count');
  const gyzarus = { name: 'Gladiator Beast Gyzarus', type: 'Fusion Monster', desc: '"Gladiator Beast Bestiari" + 1 "Gladiator Beast" monster\nMust first be Special Summoned (from your Extra Deck) by shuffling the above cards you control into the Deck.' };
  const found = contactMaterials(gyzarus, { m1: [null, m('Gladiator Beast Darius'), m('Gladiator Beast Bestiari')] });
  assert.deepEqual(found, { picks: [2, 1], how: 'deck' });
  assert.equal(contactFusion({ name: 'Polymerization Fusion', type: 'Fusion Monster', desc: '"A" + "B"' }), null);
});

test('Counting: "Level less than or equal to the number of X you control" and older "for each" wordings', async () => {
  const A = await import('../shared/card-actions.js');
  const jiang = { name: 'Ghostrick Jiangshi', type: 'Flip Effect Monster', race: 'Zombie', desc: 'When this card is flipped face-up: You can add from your Deck to your hand, 1 "Ghostrick" monster whose Level is less than or equal to the number of "Ghostrick" monsters you control.' };
  const [eff] = A.parseActions(jiang).effects;
  const step = eff.steps.find((s) => s.pick && s.pick.levelMaxOf);
  assert.ok(step, 'the Level limit is read');
  const g = (name) => ({ card: { name, type: 'Flip Effect Monster', exists: true } });
  const mine = { m1: [null, g('Ghostrick Jiangshi'), g('Ghostrick Lantern'), g('Blue-Eyes White Dragon')], st: [] };
  assert.equal(A.withCount(step, mine).pick.filter.levelMax, 2);
  const dd = A.parseActions({ name: 'D.D. Dynamite', type: 'Trap Card', race: 'Normal', desc: 'Inflict 300 damage to your opponent for each of their removed from play cards.' }).effects[0].steps[0];
  assert.deepEqual(dd.per.places, [{ zone: 'banished', side: 'theirs' }]);
  const pikeru = A.parseActions({ name: 'White Magician Pikeru', type: 'Effect Monster', race: 'Spellcaster', desc: 'During your Standby Phase, increase your Life Points by 400 points for each monster on your side of the field.' }).effects[0].steps[0];
  assert.equal(pikeru.amount, 400);
  assert.ok(pikeru.per);
});

test('Lasting battle protection for other monsters: Amazoness Queen, Substitoad', async () => {
  const L = await import('../shared/lasting-rules.js');
  const R = await import('../shared/restrictions.js');
  const queen = { name: 'Amazoness Queen', type: 'Effect Monster', race: 'Warrior', atk: 1200, def: 900, desc: '"Amazoness" monsters you control cannot be destroyed by battle.' };
  const woman = { name: 'Amazoness Swords Woman', type: 'Effect Monster', race: 'Warrior', atk: 1500, def: 1600, desc: '' };
  const dragon = { name: 'Blue-Eyes White Dragon', type: 'Normal Monster', race: 'Dragon', atk: 3000, def: 2500, desc: '' };
  const slot = (c, id) => ({ card: { ...c, id, exists: true, set: false } });
  const mine = { m1: [null, slot(queen, 'q'), slot(woman, 's')], st: [] };
  const theirs = { m1: [null, slot(dragon, 'b')], st: [] };
  const base = { targetDestroyed: true, attackerDestroyed: false, damageToDefender: 0, damageToAttacker: 1500, notes: [] };
  const res = R.applyRestrictions(base, { ...dragon, id: 'b', exists: true }, { ...woman, id: 's', exists: true }, { attackerBoard: theirs, defenderBoard: mine, turn: 3 });
  assert.equal(res.targetDestroyed, false);
  // Not the opponent's Amazoness monsters ("you control").
  const res2 = R.applyRestrictions(base, { ...dragon, id: 'b', exists: true }, { ...woman, id: 's', exists: true }, { attackerBoard: mine, defenderBoard: { m1: [null, slot(woman, 's')], st: [] }, turn: 3 });
  assert.equal(res2.targetDestroyed, true);
  const toad = L.lastingRulesOf({ name: 'Substitoad', type: 'Effect Monster', desc: '"Frog" monsters, except "Frog the Jam", cannot be destroyed by battle.' })[0];
  assert.deepEqual(toad.filter, { named: 'Frog', except: 'Frog the Jam' });
});

test('Equip Spells: piercing for the equipped monster, and the monster leaves with Re-Fusion', async () => {
  const R = await import('../shared/restrictions.js');
  const { applyBondRule } = await import('../src/rules.js');
  const shot = { id: 'e', name: 'Big Bang Shot', type: 'Spell Card', race: 'Equip', exists: true, desc: 'The equipped monster gains 400 ATK. If the equipped monster attacks a Defense Position monster, inflict piercing battle damage to your opponent. When this card leaves the field, banish the equipped monster.', equippedTo: { board: 'hostBoard', index: 1, id: 'a' } };
  const attacker = { id: 'a', name: 'Ox', type: 'Normal Monster', atk: 2000, def: 1000, exists: true };
  const wall = { id: 'w', name: 'Wall', type: 'Normal Monster', atk: 0, def: 1500, exists: true, defensePosition: true };
  const mine = { m1: [null, { card: attacker }], st: [null, { card: shot }] };
  const theirs = { m1: [null, { card: wall }], st: [] };
  const res = R.applyRestrictions({ targetDestroyed: true, defending: true, damageToDefender: 0, damageToAttacker: 0, notes: [] }, attacker, wall, { attackerBoard: mine, defenderBoard: theirs, turn: 2 });
  assert.equal(res.damageToDefender, 500);
  const empty = { card: { defenseMode: false, exists: false } };
  const before = { host: 'me', opponent: 'you', hostBoard: { m1: [empty, { card: { ...attacker, user: 'me' } }], st: [empty, { card: shot }], graveyard: [], banishedZone: [] }, guestBoard: { m1: [], st: [], graveyard: [], banishedZone: [] }, duel: { turn: 2 } };
  const after = { ...before, hostBoard: { ...before.hostBoard, st: [empty, empty], graveyard: [{ ...shot, exists: false }] } };
  const out = applyBondRule(before, after);
  assert.equal(out.hostBoard.m1[1].card.exists, false);
  assert.deepEqual(out.hostBoard.banishedZone.map((c) => c.name), ['Ox']);
  // Returned to the hand: "When this card is destroyed" doesn't happen.
  const refusion = { ...shot, name: 'Re-Fusion', desc: 'When this card is destroyed, banish the equipped monster.' };
  const b2 = { ...before, hostBoard: { ...before.hostBoard, st: [empty, { card: refusion }] } };
  const a2 = { ...b2, hostBoard: { ...b2.hostBoard, st: [empty, empty], hand: [{ ...refusion, exists: false }] } };
  assert.equal(applyBondRule(b2, a2).hostBoard.m1[1].card.exists, true);
});

test('Summon responses: Deep Dark Trap Hole (Level 5+ Effect), Eatgaboon (500 or less ATK), House of Adhesive Tape (500 or less DEF)', async () => {
  const { SUMMON_RESPONSES, summonFits } = await import('../shared/summon-responses.js');
  const big = { how: 'special', atk: 2500, def: 2000, level: 7, effect: true };
  assert.equal(summonFits(SUMMON_RESPONSES['Deep Dark Trap Hole'], big), true);
  assert.equal(summonFits(SUMMON_RESPONSES['Deep Dark Trap Hole'], { ...big, effect: false }), false);
  assert.equal(summonFits(SUMMON_RESPONSES['Deep Dark Trap Hole'], { ...big, level: 4 }), false);
  assert.equal(summonFits(SUMMON_RESPONSES['Eatgaboon'], { how: 'normal', atk: 500, def: 2000 }), true);
  assert.equal(summonFits(SUMMON_RESPONSES['Eatgaboon'], { how: 'normal', atk: 600, def: 0 }), false);
  assert.equal(summonFits(SUMMON_RESPONSES['Eatgaboon'], { how: 'special', atk: 0, def: 0 }), false);
  assert.equal(summonFits(SUMMON_RESPONSES['House of Adhesive Tape'], { how: 'flip', atk: 3000, def: 400 }), true);
  assert.equal(summonFits(SUMMON_RESPONSES['House of Adhesive Tape'], { how: 'normal', atk: 0, def: 1200 }), false);
});

test('Declaring a Type: Tribe-Infecting Virus destroys the declared Type; an unused declare is left for the player', async () => {
  const A = await import('../shared/card-actions.js');
  const virus = { name: 'Tribe-Infecting Virus', type: 'Effect Monster', race: 'Aqua', desc: 'Discard 1 card from your hand and declare 1 Type of monster. Destroy all face-up monsters of the declared Type on the field.' };
  const [e] = A.parseActions(virus).effects;
  assert.deepEqual(e.steps.map((s) => s.do), ['move', 'declare', 'move']);
  assert.equal(A.withCount(e.steps[2], {}, [], 0, 'Zombie').pick.filter.race, 'Zombie');
  assert.match(A.describeStep(e.steps[2]), /of the declared Type/);
  const hunter = { name: 'The Hunter with 7 Weapons', type: 'Effect Monster', race: 'Warrior', desc: 'When this card is Normal Summoned, declare 1 Type of monster. When battling that Type of monster, increase the ATK of this card by 1000 points during Damage Calculation.' };
  assert.equal(A.parseActions(hunter).effects.some((x) => x.steps.some((s) => s.do === 'declare')), false);
});

test('Declaring a card name: the top of the Deck (Archfiend\'s Oath) and the opponent\'s hand (Mind Crush)', async () => {
  const { applySpecial } = await import('../src/special-effects.js');
  const oath = { id: 'o', name: "Archfiend's Oath", type: 'Spell Card', exists: true, user: 'me', desc: 'Once per turn: You can pay 500 Life Points, then declare 1 card name; excavate the top card of your Deck, and if it is the declared card, add it to your hand. Otherwise, send it to the Graveyard.' };
  const crush = { id: 'm', name: 'Mind Crush', type: 'Trap Card', exists: true, user: 'me', desc: "Declare 1 card name; if that card is in your opponent's hand, they must discard all copies of it, otherwise you discard 1 random card." };
  const room = (st) => ({ host: 'me', opponent: 'you', hostBoard: { m1: [], st: [null, { card: st }], hand: [{ id: 'h1', name: 'Kuriboh' }], graveyard: [] }, guestBoard: { m1: [], st: [], hand: [{ id: 'x', name: 'Raigeki' }, { id: 'y', name: 'Raigeki' }, { id: 'z', name: 'Pot' }], graveyard: [] }, duel: { turn: 2 } });
  const deck = () => ({ mainDeck: [{ id: 'd1', name: 'Dark Hole' }, { id: 'd2', name: 'Ox' }], extraDeck: [] });
  let r = room(oath); let mine = deck();
  applySpecial({ room: r, mine, theirs: deck(), username: 'me', request: { name: oath.name, id: 'o', declared: 'dark hole' } });
  assert.deepEqual(r.hostBoard.hand.map((c) => c.name), ['Kuriboh', 'Dark Hole']);
  assert.equal(mine.mainDeck.length, 1);
  r = room(oath); mine = deck();
  applySpecial({ room: r, mine, theirs: deck(), username: 'me', request: { name: oath.name, id: 'o', declared: 'Raigeki' } });
  assert.deepEqual(r.hostBoard.graveyard.map((c) => c.name), ['Dark Hole']);
  r = room(crush);
  applySpecial({ room: r, mine: deck(), theirs: deck(), username: 'me', request: { name: crush.name, id: 'm', declared: 'Raigeki' } });
  assert.deepEqual(r.guestBoard.hand.map((c) => c.name), ['Pot']);
  assert.equal(r.guestBoard.graveyard.length, 2);
  r = room(crush);
  applySpecial({ room: r, mine: deck(), theirs: deck(), username: 'me', request: { name: crush.name, id: 'm', declared: 'Exodia' }, random: () => 0 });
  assert.deepEqual(r.hostBoard.graveyard.map((c) => c.name), ['Kuriboh']);
  assert.throws(() => applySpecial({ room: room({ ...oath, desc: 'Draw 1 card.' }), mine: deck(), theirs: deck(), username: 'me', request: { name: oath.name, id: 'o', declared: 'X' } }));
});

test('Another monster destroyed: Ancient Crimson Ape sees a monster you control destroyed, not one only sent to the GY', async () => {
  const { findTriggers } = await import('../shared/triggers.js');
  const ape = { id: 'ape', name: 'Ancient Crimson Ape', type: 'Effect Monster', race: 'Beast', exists: true, user: 'me', desc: 'Each time a monster(s) you control is destroyed and sent to the Graveyard, gain 1000 Life Points.' };
  const kuri = { id: 'k', name: 'Kuriboh', type: 'Effect Monster', race: 'Fiend', exists: true, user: 'me', desc: 'x' };
  const room = (m1, graveyard) => ({ host: 'me', opponent: 'you', duel: { turn: 3, turnPlayer: 'you', phase: 'main1', lastBy: 'you' }, hostBoard: { m1, st: [], hand: [], graveyard }, guestBoard: { m1: [], st: [], hand: [], graveyard: [] } });
  const before = room([{ card: ape }, { card: kuri }], []);
  const destroyed = room([{ card: ape }, { card: { exists: false } }], [{ ...kuri, destroyedTurn: 3 }]);
  const found = findTriggers(before, destroyed, { me: 'me', board: 'hostBoard' }).filter((t) => t.card.id === 'ape');
  assert.equal(found.length, 1);
  assert.equal(found[0].self.battled.id, 'k');
  const sent = room([{ card: ape }, { card: { exists: false } }], [kuri]);
  assert.equal(findTriggers(before, sent, { me: 'me', board: 'hostBoard' }).filter((t) => t.card.id === 'ape').length, 0);
});

test('Wave-Motion Cannon counts its controller\'s Standby Phases since it was activated', async () => {
  const { applyCountdowns, standbysPassed } = await import('../shared/countdowns.js');
  const A = await import('../shared/card-actions.js');
  const cannon = { id: 'w', name: 'Wave-Motion Cannon', type: 'Spell Card', exists: true, user: 'me', desc: 'During your Main Phase: You can send this face-up card to the GY; inflict 1000 damage to your opponent for each of your Standby Phases that have passed since this card was activated.' };
  const room = (turn, phase, card) => ({ host: 'me', opponent: 'you', duel: { turn, phase, turnPlayer: turn % 2 ? 'me' : 'you' }, hostBoard: { m1: [], st: [card] }, guestBoard: { m1: [], st: [] } });
  let r = applyCountdowns(room(3, 'main1', { exists: false }), room(3, 'main1', cannon));
  assert.equal(r.hostBoard.st[0].standbysPassed, 0);
  r = applyCountdowns(r, { ...r, duel: { turn: 5, phase: 'draw', turnPlayer: 'me' } });
  assert.equal(r.hostBoard.st[0].standbysPassed, 0);
  r = applyCountdowns(r, { ...r, duel: { turn: 5, phase: 'standby', turnPlayer: 'me' } });
  assert.equal(r.hostBoard.st[0].standbysPassed, 1);
  assert.equal(standbysPassed({ activatedTurn: 3, ownTurn: true, turn: 9, phase: 'main1' }), 3);
  const lp = A.parseActions(cannon).effects[0].steps.find((s) => s.do === 'lp');
  assert.equal(Math.abs(lp.amount) * A.countOf(lp.per, { mine: r.hostBoard, theirs: r.guestBoard, self: r.hostBoard.st[0] }), 1000);
});

test('Chaos Emperor Dragon: no other activations the turn you use its effect', async () => {
  const { turnLocksOf, lockProblems } = await import('../shared/turn-locks.js');
  const ced = { id: 'c', name: 'Chaos Emperor Dragon - Envoy of the End', type: 'Effect Monster', desc: "Once per turn: You can pay 1000 LP; send as many cards in both players' hands and on the field as possible to the GY, then inflict 300 damage to your opponent for each card sent to the opponent's GY by this effect. You cannot activate other cards or effects during the turn you activate this card's effect." };
  assert.deepEqual(turnLocksOf(ced).map((l) => [l.kind, l.when]), [['noOtherActivations', 'activate']]);
  const room = (duel) => ({ host: 'me', opponent: 'you', duel: { turn: 3, turnPlayer: 'me', phase: 'main1', ...duel }, hostBoard: { m1: [], st: [] }, guestBoard: { m1: [], st: [] } });
  const pot = { id: 'p', name: 'Pot of Greed', type: 'Spell Card', desc: 'Draw 2 cards.' };
  assert.equal(lockProblems(room({ did: { turn: 3, me: { activated: ['p'] } } }), 'me', { kind: 'activate', card: ced }).length, 1);
  assert.equal(lockProblems(room({}), 'me', { kind: 'activate', card: ced }).length, 0);
  assert.equal(lockProblems(room({ locks: [{ by: 'me', turn: 3, kind: 'noOtherActivations', source: ced.name }] }), 'me', { kind: 'activate', card: pot }).length, 1);
});

test('ATK/DEF that count: Buster Blader, Goblin King (not itself), Gren Maju Da Eiza ("?" is 0)', async () => {
  const { currentStats } = await import('../shared/stats.js');
  const blader = { id: 'b', name: 'Buster Blader', type: 'Effect Monster', race: 'Warrior', atk: 2600, def: 2300, exists: true, desc: 'Gains 500 ATK for each Dragon monster your opponent controls or is in their GY.' };
  const king = { id: 'k', name: 'Goblin King', type: 'Effect Monster', race: 'Fiend', atk: -1, def: -1, exists: true, desc: 'The ATK and DEF of this card are each equal to the number of Fiend-Type monsters on the field (excluding this card) x 1000.' };
  const maju = { id: 'g', name: 'Gren Maju Da Eiza', type: 'Effect Monster', race: 'Fiend', atk: -1, def: -1, exists: true, desc: "This card's ATK/DEF are each equal to the number of your banished cards x 400." };
  const dragon = (id) => ({ id, name: 'Dragon', type: 'Normal Monster', race: 'Dragon', atk: 1000, def: 1000, exists: true });
  const fiend = { id: 'f', name: 'Fiend', type: 'Normal Monster', race: 'Fiend', atk: 500, def: 500, exists: true };
  const room = { duel: { turn: 1 }, hostBoard: { m1: [null, blader, king, maju, fiend], st: [], graveyard: [], banishedZone: [{ id: 'x1', name: 'A' }, { id: 'x2', name: 'B' }] }, guestBoard: { m1: [null, dragon('d1')], st: [], graveyard: [dragon('d2')], banishedZone: [] } };
  assert.equal(currentStats(room, 'hostBoard', 1).atk, 3600);
  assert.equal(currentStats(room, 'hostBoard', 2).atk, 2000);
  assert.equal(currentStats(room, 'hostBoard', 3).def, 800);
});

test('Battle forms: Steamroid in damage calculation, Zanji at the end of the Damage Step', async () => {
  const { battleStats } = await import('../shared/stats.js');
  const A = await import('../shared/card-actions.js');
  const steam = { id: 's', name: 'Steamroid', type: 'Effect Monster', race: 'Machine', atk: 1800, def: 1800, exists: true, desc: "If this card attacks an opponent's monster, this card gains 500 ATK during the Damage Step only. If this card is attacked by an opponent's monster, this card loses 500 ATK during the Damage Step only." };
  const foe = { id: 'f', name: 'Foe', type: 'Normal Monster', race: 'Warrior', atk: 1900, def: 0, exists: true };
  const room = { duel: { turn: 1 }, hostBoard: { m1: [null, steam], st: [] }, guestBoard: { m1: [null, foe], st: [] } };
  assert.equal(battleStats(room, { attackerBoard: 'hostBoard', attackerIndex: 1, defenderBoard: 'guestBoard', targetIndex: 1 }).attacker.atk, 2300);
  assert.equal(battleStats(room, { attackerBoard: 'guestBoard', attackerIndex: 1, defenderBoard: 'hostBoard', targetIndex: 1 }).target.atk, 1300);
  const zanji = A.parseActions({ id: 'z', name: 'Zanji', type: 'Effect Monster', race: 'Warrior', desc: 'At the end of the Damage Step, if this card attacked: Destroy the monster this card attacked.' });
  assert.equal(zanji.effects[0].trigger, 'battled');
  assert.equal(zanji.effects[0].attacker, true);
  assert.equal(zanji.effects[0].steps[0].pick.battled, true);
});

test('Forbidden Lance: unaffected by other Spells/Traps this turn, then it ends', async () => {
  const A = await import('../shared/card-actions.js');
  const { isUnaffected } = await import('../shared/restrictions.js');
  const { applyLocks } = await import('../shared/lockdown.js');
  const lance = A.parseActions({ id: 'l', name: 'Forbidden Lance', type: 'Spell Card', race: 'Quick-Play', desc: 'Target 1 face-up monster on the field; until the end of this turn, it loses 800 ATK, but is unaffected by the effects of other Spells/Traps.' });
  assert.deepEqual(lance.effects[0].steps.map((s) => s.do), ['stats', 'unaffected']);
  const mon = { id: 'm', name: 'M', type: 'Normal Monster', atk: 1000, exists: true, unaffectedTurn: { turn: 3, kinds: ['spell', 'trap'], except: 'l' } };
  const trap = { id: 't', name: 'Mirror Force', type: 'Trap Card' };
  assert.equal(isUnaffected(mon, { by: trap, own: {}, other: {} }), true);
  assert.equal(isUnaffected(mon, { by: { id: 'l', type: 'Spell Card' }, own: {}, other: {} }), false);
  const room = { duel: { turn: 4 }, hostBoard: { m1: [null, mon], st: [] }, guestBoard: { m1: [], st: [] } };
  assert.equal(applyLocks(room).hostBoard.m1[1].unaffectedTurn, undefined);
});

test('Heart-eartH: the battle damage its controller would take goes to the other player', async () => {
  const { applyRestrictions } = await import('../shared/restrictions.js');
  const heart = { id: 'h', name: 'Number 92: Heart-eartH Dragon', type: 'XYZ Monster', atk: 0, def: 0, exists: true, desc: '3 Level 9 monsters\nThis card cannot be destroyed by battle, also your opponent takes any battle damage you would have taken from battles involving this card.' };
  const foe = { id: 'f', name: 'Foe', type: 'Normal Monster', atk: 3000, def: 0, exists: true };
  const r = applyRestrictions({ damageToDefender: 3000, damageToAttacker: 0, targetDestroyed: true, attackerDestroyed: false, notes: [] }, foe, heart, {});
  assert.equal(r.targetDestroyed, false);
  assert.equal(r.damageToDefender, 0);
  assert.equal(r.damageToAttacker, 3000);
});

test('Enterblathnir banishes the top of the Deck; Gagaga Cowboy needs Defense Position; Ra pays down to 100', async () => {
  const A = await import('../shared/card-actions.js');
  const top = A.parseActions({ id: 'e', name: 'E', type: 'Effect Monster', race: 'Machine', desc: "Once per turn: You can discard 1 card; banish the top card of your opponent's Deck, face-up." });
  assert.deepEqual(top.effects[0].steps[1], { do: 'millTheirs', n: 1, to: 'banished' });
  const eff = { turnNeeds: { selfDefense: true } };
  assert.match(A.turnNeedsProblem(eff, { turn: 2 }, 'me', { defensePosition: false }), /Defense Position/);
  assert.equal(A.turnNeedsProblem(eff, { turn: 2 }, 'me', { defensePosition: true }), null);
  const ra = A.parseActions({ id: 'r', name: 'The Winged Dragon of Ra', type: 'Effect Monster', race: 'Divine-Beast', desc: 'When this card is Normal Summoned: You can pay LP so that you only have 100 left; this card gains ATK/DEF equal to the amount of LP paid.' });
  assert.deepEqual(ra.effects[0].steps[0], { do: 'lp', who: 'me', amount: 'toLeave', keep: 100, gainSelf: true });
});

test('Stats from the step before: Copycat copies, Bazoo counts what it banished, through the next turn', async () => {
  const A = await import('../shared/card-actions.js');
  const { currentStats } = await import('../shared/stats.js');
  const copy = A.parseActions({ id: 'c', name: 'Copycat', type: 'Effect Monster', race: 'Spellcaster', desc: "If this card is Summoned: Target 1 face-up monster your opponent controls; this card's ATK/DEF become equal to that monster's original ATK/DEF." });
  const step = copy.effects[0].steps[1];
  const done = A.withCount(step, {}, [{ card: { atk: 2500, def: 2100 } }]);
  assert.deepEqual(done.set, { atk: 2500, def: 2100 });
  const bazoo = A.parseActions({ id: 'b', name: 'Bazoo the Soul-Eater', type: 'Effect Monster', race: 'Beast', desc: "Once per turn: You can banish up to 3 monsters from your Graveyard; this card gains 300 ATK for each, until the end of your opponent's turn." });
  const gain = A.withCount(bazoo.effects[0].steps[1], {}, [], 2);
  assert.equal(gain.atk, 600);
  assert.equal(gain.until, 'next');
  const me = { id: 'b', name: 'Bazoo', type: 'Normal Monster', atk: 1600, def: 900, exists: true, gainedNext: { turn: 4, atk: 600, def: 0 } };
  const at = (turn) => currentStats({ duel: { turn }, hostBoard: { m1: [null, me], st: [] }, guestBoard: { m1: [], st: [] } }, 'hostBoard', 1).atk;
  assert.equal(at(4), 2200); assert.equal(at(5), 2200); assert.equal(at(6), 1600);
});

test('Lasting stats with a "While" condition: Cybernetic Cyclopean, Kizan (not counting itself)', async () => {
  const { currentStats } = await import('../shared/stats.js');
  const cyc = { id: 'cy', name: 'Cybernetic Cyclopean', type: 'Effect Monster', race: 'Machine', atk: 1400, def: 200, exists: true, desc: 'While you have no cards in your hand, this card gains 1000 ATK.' };
  const room = (hand) => ({ duel: { turn: 1 }, hostBoard: { m1: [null, cyc], st: [], hand }, guestBoard: { m1: [], st: [] } });
  assert.equal(currentStats(room([]), 'hostBoard', 1).atk, 2400);
  assert.equal(currentStats(room([{ id: 'h', name: 'X' }]), 'hostBoard', 1).atk, 1400);
  const kizan = { id: 'kz', name: 'Legendary Six Samurai - Kizan', type: 'Effect Monster', race: 'Warrior', atk: 1800, def: 500, exists: true, desc: 'While you control 2 or more other "Six Samurai" monsters, this card gains 300 ATK and DEF.' };
  const sam = (id) => ({ id, name: 'The Six Samurai - Yaichi', type: 'Effect Monster', race: 'Warrior', atk: 1300, def: 800, exists: true });
  const r2 = { duel: { turn: 1 }, hostBoard: { m1: [null, kizan, sam('a')], st: [] }, guestBoard: { m1: [], st: [] } };
  assert.equal(currentStats(r2, 'hostBoard', 1).atk, 1800);
  r2.hostBoard.m1.push(sam('b'));
  assert.equal(currentStats(r2, 'hostBoard', 1).atk, 2100);
});

test('Effect conditions are checked: Treacherous Trap Hole, Fiend Megacyber, Ancient Leaf, Turbo Booster, Treeborn Frog', async () => {
  const A = await import('../shared/card-actions.js');
  const eff = (name, desc, type = 'Trap Card') => A.parseActions({ id: name, name, type, race: 'Normal', desc }).effects[0];
  const mon = (id) => ({ id, name: 'M' + id, type: 'Normal Monster', atk: 1000, def: 1000, exists: true });
  const board = (m1 = [], st = [], graveyard = [], lifePoints = 8000) => ({ m1, st, graveyard, hand: [], lifePoints });
  const tth = eff('Treacherous Trap Hole', 'If you have no Trap Cards in your Graveyard: Target 2 monsters on the field; destroy those targets.');
  assert.equal(A.boardNeedsProblem(tth, board(), board()), null);
  assert.match(A.boardNeedsProblem(tth, board([], [], [{ id: 't', name: 'T', type: 'Trap Card' }]), board()), /no Trap/);
  const meg = eff('The Fiend Megacyber', 'If your opponent controls at least 2 more monsters than you do, you can Special Summon this card (from your hand).', 'Effect Monster');
  assert.match(A.boardNeedsProblem(meg, board(), board([mon(1)])), /at least 2 more monsters/);
  assert.equal(A.boardNeedsProblem(meg, board(), board([mon(1), mon(2)])), null);
  const leaf = eff('Ancient Leaf', 'If you have 9000 or more Life Points: Pay 2000 Life Points; draw 2 cards.', 'Spell Card');
  assert.match(A.boardNeedsProblem(leaf, board(), board()), /9000 or more/);
  assert.equal(A.boardNeedsProblem(leaf, board([], [], [], 9500), board()), null);
  const turbo = eff('Turbo Booster', 'If you have Normal Summoned a monster this turn: You can Special Summon this card from your hand.', 'Effect Monster');
  const duel = (normalSummon) => ({ turn: 3, normalSummon });
  assert.match(A.turnNeedsProblem(turbo, duel(null), 'me'), /Normal Summoned/);
  assert.match(A.turnNeedsProblem(turbo, duel({ turn: 3, by: 'me', name: null }), 'me'), /Normal Summoned/);
  assert.equal(A.turnNeedsProblem(turbo, duel({ turn: 3, by: 'me', name: 'X' }), 'me'), null);
  const frog = eff('Treeborn Frog', 'Once per turn, during your Standby Phase, if this card is in your Graveyard and you do not control "Treeborn Frog": You can Special Summon this card. You must control no Spell/Trap Cards to activate and to resolve this effect.', 'Effect Monster');
  assert.equal(frog.phase, 'standby');
  assert.deepEqual(frog.controlNone.map((f) => f.kind), ['card', 'spelltrap']);
});

test('Injection Fairy Lily pays 2000 LP for 3000 ATK in the damage calculation, defending too', async () => {
  const { findBattleTricks, useBattleTrick } = await import('../shared/battle-tricks.js');
  const empty = () => ({ card: { exists: false } });
  const lily = { id: 2, name: 'Injection Fairy Lily', type: 'Effect Monster', atk: 400, def: 1500, exists: true, user: 'friend', desc: "If this card attacks or is attacked, during damage calculation (in either player's turn): You can pay 2000 LP once per battle; this card gains 3000 ATK during that damage calculation only." };
  const ogre = { id: 1, name: 'Ogre', type: 'Normal Monster', atk: 2400, def: 1000, exists: true, user: 'yugi' };
  const board = (m, lifePoints = 8000) => ({ m1: [empty(), m, empty(), empty(), empty(), empty()], st: [empty(), empty(), empty(), empty(), empty(), empty(), empty()], hand: [], graveyard: [], lifePoints });
  const room = (lp) => ({ host: 'yugi', opponent: 'friend', duel: { turn: 3, pendingAttack: { by: 'yugi', status: 'damageStep', attackerIndex: 1, attackerId: 1, targetIndex: 1, targetId: 2 } }, hostBoard: board(ogre), guestBoard: board(lily, lp) });
  const own = findBattleTricks(room(8000), 'defender').find((o) => o.from === 'field');
  assert.ok(own, 'Lily is offered');
  const r = useBattleTrick(room(8000), 'defender', own, 'friend');
  assert.equal(r.writes['guestBoard.lifePoints'], 6000);
  assert.equal(r.boosts[0].atk, 3000);
  assert.equal(r.boosts[0].until, 'attack');
  assert.equal(findBattleTricks(room(2000), 'defender').some((o) => o.from === 'field'), false, 'not with only 2000 LP');
});

test('Copies of a card share its id: Swap Frog can discard another Swap Frog', async () => {
  const A = await import('../shared/card-actions.js');
  const frog = { id: 9126351, name: 'Swap Frog', type: 'Effect Monster', race: 'Aqua', attribute: 'WATER', atk: 1000, def: 500, desc: 'You can Special Summon this card (from your hand) by discarding 1 other WATER monster.' };
  const hand = [{ id: 1, name: 'Tragoedia', type: 'Effect Monster', attribute: 'DARK' }, frog, { ...frog }, { ...frog }];
  const step = A.parseActions(frog).effects[0].steps[0];
  const empty = { m1: [], st: [], hand: [], graveyard: [] };
  const got = A.candidates({ step, mine: { ...empty, hand }, theirs: empty, self: { side: 'mine', zone: 'hand', index: 1, id: frog.id, card: frog } });
  assert.deepEqual(got.map((o) => o.index), [2, 3]);
  // Without the place: still only one copy left out.
  const noIndex = A.candidates({ step, mine: { ...empty, hand }, theirs: empty, self: { side: 'mine', zone: 'hand', id: frog.id, card: frog } });
  assert.equal(noIndex.length, 2);
  assert.equal(A.withoutOne(hand, frog, 3).length, 3);
  assert.equal(A.withoutOne([frog, { ...frog }], frog).length, 1);
});

test('Damage Step effects: offered to the right player, then carried out on the monster it battles', async () => {
  const { damageStepOptions, findBattleTricks, battleEffectUsedWrite } = await import('../shared/battle-tricks.js');
  const { runEffect } = await import('../scripts/bot-brain.js');
  const empty = () => ({ card: { exists: false } });
  const board = (m, lifePoints = 8000) => ({ m1: [empty(), m, empty(), empty(), empty(), empty()], st: [empty(), empty(), empty(), empty(), empty(), empty(), empty()], hand: [], graveyard: [], lifePoints });
  const ogre = { id: 1, name: 'Ogre', type: 'Normal Monster', atk: 2400, def: 1000, exists: true, user: 'yugi' };
  const yubel = { id: 2, name: 'Yubel', type: 'Effect Monster', atk: 0, def: 0, exists: true, user: 'bot', desc: "Before damage calculation, when this face-up Attack Position card is attacked by an opponent's monster: Inflict damage to your opponent equal to that monster's ATK." };
  const room = (attacker, target) => ({ host: 'yugi', opponent: 'bot', duel: { turn: 3, pendingAttack: { by: 'yugi', status: 'declared', attackerIndex: 1, attackerId: attacker.id, targetIndex: 1, targetId: target.id } }, hostBoard: board(attacker), guestBoard: board(target) });
  // Yubel, attacked: the defender's, and it must be used.
  const r1 = room(ogre, yubel);
  assert.equal(damageStepOptions(r1, 'attacker').length, 0);
  const [y] = damageStepOptions(r1, 'defender');
  assert.ok(y && y.trick.mandatory, 'Yubel is offered to the defender');
  assert.ok(findBattleTricks(r1, 'defender').some((o) => o.key === y.key));
  const io = { take: async () => null, draw: async () => null, put: async () => {} };
  const done = await runEffect({ card: yubel, effect: y.trick.effect, mine: r1.guestBoard, theirs: r1.hostBoard, self: y.self, me: 'bot', opponent: 'yugi', io, turn: 3 });
  assert.equal(done.theirs.lifePoints, 8000 - 2400);
  // Used once per battle.
  const after = { ...r1, duel: { ...r1.duel, pendingAttack: { ...r1.duel.pendingAttack, ...{ ownEffectsUsed: battleEffectUsedWrite(r1, y)['duel.pendingAttack.ownEffectsUsed'] } } } };
  assert.equal(damageStepOptions(after, 'defender').length, 0);
  // Face-down Yubel: not offered.
  assert.equal(damageStepOptions(room(ogre, { ...yubel, set: true, defensePosition: true }), 'defender').length, 0);
  // Paladin of White Dragon attacking a face-down monster: destroys it.
  const paladin = { id: 3, name: 'Paladin of White Dragon', type: 'Ritual Effect Monster', atk: 1900, def: 1200, exists: true, user: 'yugi', desc: 'At the start of the Damage Step, if this card attacks a face-down Defense Position monster: Destroy that face-down monster.' };
  const setMon = { id: 4, name: 'Big Shield Gardna', type: 'Effect Monster', atk: 100, def: 2600, exists: true, set: true, defensePosition: true, user: 'bot' };
  const r2 = room(paladin, setMon);
  const [p] = damageStepOptions(r2, 'attacker');
  assert.ok(p && p.trick.mandatory, 'Paladin is offered to the attacker');
  const hit = await runEffect({ card: paladin, effect: p.trick.effect, mine: r2.hostBoard, theirs: r2.guestBoard, self: p.self, me: 'yugi', opponent: 'bot', io, turn: 3 });
  assert.equal(hit.theirs.m1[1].card ? hit.theirs.m1[1].card.exists : hit.theirs.m1[1].exists, false);
  assert.equal(hit.theirs.graveyard.at(-1).name, 'Big Shield Gardna');
  assert.equal(damageStepOptions(room(paladin, { ...setMon, set: false }), 'attacker').length, 0, 'not on a face-up monster');
});

test('Suijin makes the attacking monster\'s ATK 0 for the damage calculation, only when attacked', async () => {
  const { findBattleTricks, useBattleTrick } = await import('../shared/battle-tricks.js');
  const empty = () => ({ card: { exists: false } });
  const board = (m) => ({ m1: [empty(), m, empty(), empty(), empty(), empty()], st: [empty(), empty(), empty(), empty(), empty(), empty(), empty()], hand: [], graveyard: [], lifePoints: 8000 });
  const suijin = { id: 2, name: 'Suijin', type: 'Effect Monster', atk: 2500, def: 2400, exists: true, user: 'bot', desc: "During damage calculation in your opponent's turn, if this card is being attacked: You can target the attacking monster; make that target's ATK 0 during damage calculation only (this is a Quick Effect). This effect can only be used once while this card is face-up on the field." };
  const bluey = { id: 1, name: 'Blue-Eyes White Dragon', type: 'Normal Monster', atk: 3000, def: 2500, exists: true, user: 'yugi' };
  const room = { host: 'yugi', opponent: 'bot', duel: { turn: 3, pendingAttack: { by: 'yugi', status: 'declared', attackerIndex: 1, attackerId: 1, targetIndex: 1, targetId: 2 } }, hostBoard: board(bluey), guestBoard: board(suijin) };
  const own = findBattleTricks(room, 'defender').find((o) => o.trick && o.trick.zeroFoe);
  assert.ok(own, 'Suijin is offered when attacked');
  const r = useBattleTrick(room, 'defender', own, 'bot');
  assert.equal(r.boosts[0].atk, -3000);
  assert.equal(r.boosts[0].board, 'hostBoard');
  const attacking = { ...room, duel: { ...room.duel, pendingAttack: { by: 'bot', status: 'declared', attackerIndex: 1, attackerId: 2, targetIndex: 1, targetId: 1 } } };
  assert.equal(findBattleTricks(attacking, 'attacker').some((o) => o.trick && o.trick.zeroFoe), false, 'not when it attacks');
  // Once while face-up: the use marks Suijin, and a later battle doesn't offer it again.
  const row = r.writes['guestBoard.m1'];
  assert.ok(Array.isArray(row) && row[1].usedFaceUp, 'the Monster Zone row is written with the mark');
  const later = { ...room, guestBoard: { ...room.guestBoard, m1: row } };
  assert.equal(findBattleTricks(later, 'defender').some((o) => o.trick && o.trick.zeroFoe), false, 'not again while face-up');
});

test('During damage calculation: costs from the field, hand and graveyard, and the battle results', async () => {
  const { damageStepOptions } = await import('../shared/battle-tricks.js');
  const { applyModifiers, battleModWrite } = await import('../shared/attack-responses.js');
  const { currentStats } = await import('../shared/stats.js');
  const { runEffect } = await import('../scripts/bot-brain.js');
  const empty = () => ({ card: { exists: false } });
  const board = (m, extra = {}) => ({ m1: [empty(), m, empty(), empty(), empty(), empty()], st: [empty(), empty(), empty(), empty(), empty(), empty(), empty()], hand: [], graveyard: [], lifePoints: 8000, ...extra });
  const io = { take: async () => null, draw: async () => null, put: async () => {} };
  const room = (attacker, target, hostExtra, guestExtra) => ({ host: 'yugi', opponent: 'bot', duel: { turn: 3, pendingAttack: { by: 'yugi', status: 'damageStep', attackerIndex: 1, attackerId: attacker.id, targetIndex: 1, targetId: target.id } },
    hostBoard: board(attacker, hostExtra), guestBoard: board(target, guestExtra) });
  const run = (r, o, mineB, theirsB, me) => runEffect({ card: o.card, effect: o.trick.effect, mine: r[mineB], theirs: r[theirsB], self: o.self, me, opponent: me === 'yugi' ? 'bot' : 'yugi', io, turn: 3 });
  const ogre = { id: 1, name: 'Ogre', type: 'Normal Monster', race: 'Warrior', atk: 2400, def: 1000, exists: true, user: 'bot' };
  // Number 62 attacking: detach 1, +200 ATK per Rank on the field, for this damage calculation.
  const n62 = { id: 62, name: 'Number 62: Galaxy-Eyes Prime Photon Dragon', type: 'XYZ Monster', frameType: 'xyz', race: 'Dragon', level: 8, atk: 4000, def: 3000, exists: true, user: 'yugi', xyzMaterials: [{ id: 9, name: 'Mat', user: 'yugi' }],
    desc: '2 Level 8 monsters\nIf this card battles, during damage calculation (Quick Effect): You can detach 1 material from this card once per battle; this card gains ATK equal to the combined Ranks of all Xyz Monsters currently on the field x 200, during that damage calculation only.' };
  const r1 = room(n62, ogre);
  const [o62] = damageStepOptions(r1, 'attacker');
  assert.ok(o62, 'Number 62 is offered to the attacker');
  const d1 = await run(r1, o62, 'hostBoard', 'guestBoard', 'yugi');
  const after = { ...r1, hostBoard: d1.mine };
  assert.equal(currentStats(after, 'hostBoard', 1).atk, 4000 + 8 * 200);
  assert.equal(currentStats({ ...after, duel: { ...after.duel, pendingAttack: null } }, 'hostBoard', 1).atk, 4000, 'only during the attack');
  // Hedge Guard in the defender's hand: halve its monster's ATK, and it isn't destroyed by this battle.
  const hedge = { id: 70, name: 'Hedge Guard', type: 'Effect Monster', race: 'Plant', atk: 0, def: 0, user: 'bot',
    desc: 'During damage calculation, in either player\'s turn, when a monster you control attacks or is attacked: You can send this card from your hand to the Graveyard; halve the ATK of that monster you control until the end of this turn, but that monster cannot be destroyed by this battle.' };
  const bluey = { id: 2, name: 'Blue-Eyes White Dragon', type: 'Normal Monster', race: 'Dragon', atk: 3000, def: 2500, exists: true, user: 'yugi' };
  const r2 = room(bluey, ogre, {}, { hand: [hedge] });
  const oh = damageStepOptions(r2, 'defender').find((o) => o.card.name === 'Hedge Guard');
  assert.ok(oh && oh.from === 'hand');
  const d2 = await run(r2, oh, 'guestBoard', 'hostBoard', 'bot');
  assert.equal(d2.mine.hand.length, 0);
  assert.equal(d2.mine.graveyard.at(-1).name, 'Hedge Guard');
  assert.deepEqual(d2.battleMods, ['safe']);
  assert.equal(currentStats({ ...r2, guestBoard: d2.mine }, 'guestBoard', 1).atk, 1200);
  const mods = battleModWrite(r2.duel, 'safe', 'bot')['duel.pendingAttack.modifiers'];
  const res = applyModifiers({ targetDestroyed: true, attackerDestroyed: false, damageToDefender: 1800, damageToAttacker: 0 }, mods);
  assert.equal(res.targetDestroyed, false);
  // Shield Warrior from the graveyard; Shien's Squire only for a "Six Samurai" monster.
  const shield = { id: 71, name: 'Shield Warrior', type: 'Effect Monster', race: 'Warrior', atk: 800, def: 1600, user: 'bot', desc: "During damage calculation, in either player's turn: You can banish this card from your Graveyard; monsters you control cannot be destroyed by this battle." };
  const squire = { id: 72, name: "Shien's Squire", type: 'Effect Monster', race: 'Warrior', atk: 500, def: 500, user: 'bot', desc: 'During damage calculation, in either player\'s turn, if a "Six Samurai" monster you control battles: You can send this card from your hand to the Graveyard; that monster cannot be destroyed by battle this turn.' };
  const r3 = room(bluey, ogre, {}, { hand: [squire], graveyard: [shield] });
  const names = damageStepOptions(r3, 'defender').map((o) => `${o.card.name}@${o.from}`);
  assert.ok(names.includes('Shield Warrior@graveyard'));
  assert.ok(!names.some((n) => n.startsWith("Shien's Squire")), 'Ogre is not a Six Samurai monster');
  // Number 54 (the attacker's damage goes to the defender) and the defender taking none.
  assert.deepEqual(applyModifiers({ damageToDefender: 0, damageToAttacker: 500 }, { reflectAttacker: true }), { damageToDefender: 500, damageToAttacker: 0, gainToDefender: 0 });
  assert.equal(applyModifiers({ damageToDefender: 600, damageToAttacker: 0 }, { noDamageDefender: true }).damageToDefender, 0);
});

test('The server takes battle-only ATK off when the attack is over', async () => {
  const { applyDuelRules } = await import('../src/duel.js');
  const mon = { id: 62, name: 'Number 62', atk: 4000, def: 3000, exists: true, gainedBattle: { turn: 3, atk: 1600, def: 0 }, setStats: { atk: 100, turn: 3, battle: true } };
  const empty = () => ({ card: { exists: false } });
  const room = (pendingAttack) => ({ host: 'yugi', opponent: 'bot', duel: { turn: 3, turnPlayer: 'yugi', phase: 'battle', pendingAttack },
    hostBoard: { m1: [empty(), { card: mon }, empty(), empty(), empty(), empty()] }, guestBoard: { m1: [empty(), empty(), empty(), empty(), empty(), empty()] } });
  const before = room({ by: 'yugi', attackerIndex: 1, attackerId: 62, targetIndex: null });
  const during = applyDuelRules(before, room({ by: 'yugi', attackerIndex: 1, attackerId: 62, targetIndex: null }));
  assert.ok(during.hostBoard.m1[1].card.gainedBattle, 'kept during the attack');
  const after = applyDuelRules(before, room(null));
  assert.equal(after.hostBoard.m1[1].card.gainedBattle, undefined);
  assert.equal(after.hostBoard.m1[1].card.setStats, undefined);
});

test('Treeborn Frog stays in the graveyard while a monster is equipped as a Spell (Sea Lancer)', async () => {
  const { findTriggers } = await import('../shared/triggers.js');
  const empty = () => ({ card: { exists: false } });
  const treeborn = { id: 12538374, name: 'Treeborn Frog', type: 'Effect Monster', race: 'Aqua', atk: 100, def: 100, user: 'yugi',
    desc: 'Once per turn, during your Standby Phase, if this card is in your Graveyard and you do not control "Treeborn Frog": You can Special Summon this card. You must control no Spell/Trap Cards to activate and to resolve this effect.' };
  const dupe = { id: 46239604, name: 'Dupe Frog', type: 'Effect Monster', race: 'Aqua', atk: 100, def: 2000, exists: true, user: 'yugi', equippedTo: { index: 1, id: 7 } };
  const room = (st) => ({ host: 'yugi', opponent: 'bot', duel: { turn: 5, turnPlayer: 'yugi', phase: 'standby' },
    hostBoard: { m1: [empty(), empty(), empty(), empty(), empty(), empty()], st, hand: [], graveyard: [treeborn], lifePoints: 8000 },
    guestBoard: { m1: [empty(), empty(), empty(), empty(), empty(), empty()], st: [empty(), empty(), empty(), empty(), empty(), empty(), empty()], hand: [], graveyard: [], lifePoints: 8000 } });
  const before = (r) => ({ ...r, duel: { ...r.duel, phase: 'draw' } });
  const offered = (st) => findTriggers(before(room(st)), room(st), { me: 'yugi', board: 'hostBoard' }).some((t) => t.card && t.card.name === 'Treeborn Frog');
  const none = [empty(), empty(), empty(), empty(), empty(), empty(), empty()];
  assert.equal(offered(none), true, 'no Spell/Trap Cards: offered');
  const equipped = [empty(), { card: dupe }, empty(), empty(), empty(), empty(), empty()];
  assert.equal(offered(equipped), false, 'an equipped monster counts as a Spell Card');
});

test('The log names the generic Token card "a Token"', async () => {
  const { applyDuelRules } = await import('../src/duel.js');
  const empty = () => ({ card: { exists: false } });
  const token = { user: 'yugi', id: 'token', desc: 'This card can be used as any Token.', exists: true };
  const room = (m) => ({ host: 'yugi', opponent: 'bot', duel: { turn: 15, turnPlayer: 'yugi', phase: 'main1', log: [] },
    hostBoard: { m1: [empty(), empty(), empty(), m, empty(), empty()] }, guestBoard: { m1: [empty(), empty(), empty(), empty(), empty(), empty()] } });
  const after = applyDuelRules(room(empty()), room({ card: token }));
  assert.ok(after.duel.log.some((l) => l.text === 'yugi summoned a Token.'), JSON.stringify(after.duel.log));
});
