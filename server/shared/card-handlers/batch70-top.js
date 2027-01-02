// Cards nobody had started: reactions to what just left, arrived or was Summoned.
import { SELF, pick, target, all, battled, move, summon, destroy, lp, effect, spell, once } from './kit.js';

const M = { kind: 'monster' };
const UP = { kind: 'monster', faceUp: true };
const CARD = { kind: 'card' };
const GY = 'graveyard';
const cost = { cost: true };
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const inHand = { ...SELF, from: ['hand'] };
const inGrave = (filter = M) => ({ ...battled(filter), from: [GY] });
const choose = (p, more = {}) => ({ do: 'choose', pick: p, ...more });

export default {
  'Worm Noble': { effects: [effect("FLIP: If this card is flipped face-up by an opponent's monster's attack, inflict damage to your opponent equal to half the attacking monster's ATK.", [
    choose(battled()), lp('opponent', 0, { equalTo: 'atk', half: true, sign: -1, say: "Inflict damage equal to half the attacking monster's ATK" })], { trigger: 'attackedFaceDown', noResponse: true })] },
  Intercept: { effects: [spell('Activate only when a monster is Tribute Summoned with 1 Tribute. Take control of that monster.', [
    move(battled(), 'field', { control: true, say: 'Take control of that monster' })], { whenText: 'when your opponent Tribute Summons a monster with 1 Tribute' })] },
  'Neo Flamvell Origin': { effects: [effect('If you control a face-up "Flamvell" monster, except "Neo Flamvell Origin", and your opponent has 3 or less cards in their Graveyard, you can Special Summon this card from your hand.', [summon(inHand)], { from: ['hand'], ...MAIN,
    boardNeeds: [{ side: 'mine', min: 1, filter: { ...UP, named: 'Flamvell', notNames: ['Neo Flamvell Origin'] } }, { theirGraveMax: 3 }] })] },
  'Hunter of Black Feathers': { effects: [effect('While your opponent controls 2 or more face-up monsters, all of the same Type, you can send 1 card from your hand to the Graveyard to select and destroy 1 face-up monster your opponent controls.', [
    move(pick('hand', 'mine', CARD), GY, cost), destroy(target('theirs'))], { ...MAIN, boardNeeds: [{ theirsShareType: 2 }] })] },
  'Supremacy Berry': { effects: [
    spell("If your Life Points were lower than your opponent's when this card was activated, gain 2000 Life Points.", [lp('me', 2000)], { boardNeeds: [{ lpLower: true }], choice: 'berry' }),
    spell("If your Life Points were higher than your opponent's, you take 1000 damage.", [lp('me', -1000)], { boardNeeds: [{ lpHigher: true }], choice: 'berry' })] },
  'Fabled Dyf': { effects: [effect('When a "Fabled" monster is sent from the hand to your GY: You can Tribute this card, then target 1 of those monsters; Special Summon it.', [
    move(SELF, GY, { cost: true, tribute: true }), summon(inGrave({ ...M, named: 'Fabled' }))], { whenText: 'when a "Fabled" monster is sent from your hand to your Graveyard (choose that monster)' })] },
  Cracking: { effects: [
    spell('Once per turn, when a monster is sent from the field to the Graveyard by a card effect: Inflict 800 damage to its owner.', [lp('opponent', -800)], { whenText: "when a monster is sent from the field to your opponent's Graveyard by a card effect", ...once(0) }),
    spell('Once per turn, when a monster is sent from the field to the Graveyard by a card effect: Its owner takes 800 damage.', [lp('me', -800)], { noResponse: true, whenText: 'when a monster is sent from the field to your Graveyard by a card effect', ...once(0) })] },
  'Dimensional Inversion': { effects: [spell("Activate only when a monster you own is removed from play by an opponent's effect. Special Summon 1 of those monsters.", [
    summon({ ...battled(M), from: ['banished'] })], { whenText: "when a monster you own is banished by your opponent's card effect" })] },
  'Puzzle Reborn': { effects: [spell('If exactly 1 monster you control (and no other cards) is destroyed by a card effect: Target that monster; Special Summon that target.', [
    summon(inGrave())], { whenText: 'when exactly 1 monster you control (and no other card) is destroyed by a card effect' })] },
  Return: { effects: [spell('When your opponent adds a card(s) from the Graveyard to their hand: They must shuffle 1 of those cards into their Deck.', [
    move(pick('hand', 'theirs', { ...CARD, gained: true }, { theirChoice: true }), 'deck')], { whenText: 'when your opponent adds a card from the Graveyard to their hand' })] },
  'Attack Pheromones': { effects: [spell('If a Reptile monster you control attacks a Defense Position monster, change that monster to face-up Attack Position at the end of the Damage Step.', [
    { do: 'position', pick: battled(M), to: 'attack' }], { whenText: 'when a Reptile monster you control has attacked a Defense Position monster (choose that monster)', noResponse: true })] },
  'Brain Hazard': { effects: [spell('Select 1 of your removed from play Psychic-Type monsters, and Special Summon it.', [
    summon(pick('banished', 'mine', { ...M, race: 'Psychic' }, { target: true }), null, { bond: true })])] },
  'Ally of Justice Omni-Weapon': { effects: [effect('When this card destroys a LIGHT monster by battle and sends it to the Graveyard, draw 1 card. If that card is a Level 4 or lower DARK monster, you can reveal that card to Special Summon it.', [
    { do: 'draw', n: 1, show: true }, summon(pick('hand', 'mine', M), null, { sameTarget: true, optional: true, ifLastIs: { ...M, attribute: 'DARK', levelMin: 1, levelMax: 4 }, say: 'If it is a Level 4 or lower DARK monster, you can Special Summon it' })], { trigger: 'battleKill', battledAttribute: 'LIGHT' })] },
  Contact: { effects: [spell('Send all "Chrysalis" monsters you control to the Graveyard, and Special Summon 1 monster from your hand or Deck that is written in the card text of those cards.', [
    move(all('monsters', 'mine', { ...UP, named: 'Chrysalis' }), GY), summon(pick(['hand', 'deck'], 'mine', M, { listedByLast: true, listedAny: true }), null, { ifDone: true })], { boardNeeds: [{ side: 'mine', min: 1, filter: { ...UP, named: 'Chrysalis' } }] })] },
  'Puppet King': { effects: [effect("When your opponent adds a Monster Card to their hand, except by drawing, you can Special Summon this card from your hand. If you do, destroy it during your next turn's End Phase.", [
    summon(inHand, null, { endPhase: 'destroy', endPhaseTurn: 'yourNext' })], { from: ['hand'], whenText: 'when your opponent adds a Monster Card to their hand, except by drawing it' })] },
  'Dice-nied': { effects: [spell('Each time your opponent Special Summons a monster: Roll a six-sided die, and return it to the hand if its current Level is the same as the result.', [
    { do: 'die', unless: [] }, move(all('monsters', 'theirs', { ...UP, gained: true }, { levelsOfRoll: true }), 'hand', { say: 'Return every monster just Special Summoned with that Level to the hand' })], { trigger: 'otherSummoned', watched: { side: 'theirs', how: ['special'], filter: M, together: true }, noResponse: true })] },
};
