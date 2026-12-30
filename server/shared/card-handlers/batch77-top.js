// Counts taken when an effect resolves: Equip Cards on this card, counters removed, copies in the Graveyard, cards over 4.
import { SELF, pick, all, move, summon, destroy, effect, spell, once, some } from './kit.js';

const M = { kind: 'monster' };
const UP = { kind: 'monster', faceUp: true };
const CARD = { kind: 'card' };
const GY = 'graveyard';
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };

export default {
  'Snyffus': some(['Once per turn, you can Tribute 1 Plant-Type monster', 'When a Plant-Type monster', 'If you do, remove this card from play', 'If you do, banish this card'], [
    effect('Once per turn, you can Tribute 1 Plant-Type monster to select and destroy 1 face-up card your opponent controls.', [
      move(pick('monsters', 'mine', { ...M, race: 'Plant' }), GY, { cost: true, tribute: true }), destroy(pick(['monsters', 'spelltraps'], 'theirs', { ...CARD, faceUp: true }, { target: true }))], { ...once(), ...MAIN }),
    effect('When a Plant-Type monster on the field is destroyed while this card is in the Graveyard, you can Special Summon this card from the Graveyard. If you do, banish it when it leaves the field.', [
      summon({ ...SELF, from: [GY] }, null, { banishOnLeave: true })], { from: [GY], whenText: 'when a Plant-Type monster on the field is destroyed while this card is in the Graveyard' })]),
  'Vylon Soldier': { effects: [effect("When this card declares an attack: You can target monsters your opponent controls, up to the number of Equip Cards equipped to this card; change those targets' battle positions.", [
    { do: 'position', pick: pick('monsters', 'theirs', M, { upTo: true, target: true, countEquips: true }), to: 'other', say: "Change the battle positions of your opponent's monsters, up to the number of Equip Cards on this card" }], { trigger: 'attacks' })] },
  'Symbol of Heritage': some(['Activate only while there are 3 Monster Cards', 'If there are 3 Monster Cards with the same name'], [spell('If there are 3 Monster Cards with the same name in your Graveyard: Select 1 of those monsters, Special Summon it, and equip it with this card.', [
    summon(pick(GY, 'mine', M, { target: true, copies: 3 })), { do: 'equipSelf', pick: pick('monsters', 'mine', UP), sameTarget: true, ifDone: true, say: 'Equip this card to that monster' }])]),
  'Mist Valley Windmaster': { effects: [effect('Once per turn, if both players have 5 or more cards in their hand, you can activate this effect to make both players send cards from their hand to the Graveyard until they have 4 cards.', [
    move(pick('hand', 'mine', CARD, { downTo: 4 }), GY, { say: 'Send cards from your hand to the graveyard until you have 4' }),
    move(pick('hand', 'theirs', CARD, { downTo: 4, theirChoice: true }), GY, { say: 'Your opponent sends cards from their hand to the graveyard until they have 4' })], { ...once(), ...MAIN, boardNeeds: [{ handMin: 5 }], handNeeds: { theirs: 5 } })] },
  'Chaos Zone': some(['Once per turn: You can remove 4 or more Chaos Counters'], [effect('Once per turn: You can remove 4 or more Chaos Counters from this card, then target 1 banished monster with a Level equal to the number removed; Special Summon that target.', [
    { do: 'uncounter', n: 'any', min: 4, from: 'self', cost: true }, summon(pick('banished', 'either', M, { target: true, levelOfRemoved: true }))], { from: ['spelltraps'], ...once(), ...MAIN })]),
};
