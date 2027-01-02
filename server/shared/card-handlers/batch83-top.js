// Levels for Life Points, the top cards put under the Deck, and Destruction Punch.
import { pick, battled, destroy, lp, stats, move, effect, spell, once, some } from './kit.js';

const UP = { kind: 'monster', faceUp: true };
const GY = 'graveyard';

export default {
  'Star Blast': { effects: [spell('Pay any number of Life Points in multiples of 500; reduce the Level of 1 monster you control by 1 for each 500 Life Points you paid, until the End Phase.', [
    { do: 'payMultiple', unit: 500, most: 5500, say: 'Pay LP in multiples of 500' },
    { do: 'level', pick: pick(['monsters', 'hand'], 'mine', { ...UP, levelMin: 2 }), by: 0, perPaid: 500, untilEndPhase: true, say: 'Reduce the Level of 1 monster you control or in your hand by 1 for each 500 LP you paid' }])] },
  'Gishki Mollusk': { effects: [effect('When this card is sent to the Graveyard by a card effect: Look at the top 3 cards of your Deck, then return them all to the top or to the bottom of the Deck, in any order.', [
    { do: 'orderTop', n: 3, askEnd: true, say: 'Look at the top 3 cards of your Deck and return them to the top or the bottom, in any order' }], { trigger: GY, cause: 'effect', from: [GY] })] },
  'The Big Saturn': some(['Once per turn: You can discard 1 card and pay 1000', 'When this card in your possession is destroyed'], [
    effect('Once per turn: You can discard 1 card and pay 1000 Life Points; this card gains 1000 ATK until the End Phase.', [
      move(pick('hand', 'mine', { kind: 'card' }), GY, { cost: true, discard: true }), lp('me', -1000, { cost: true }), stats('self', 1000, 0, 'turn')], once(0)),
    effect("When this card in your possession is destroyed by your opponent's card effect and sent to your Graveyard: Both players take damage equal to this card's ATK in the Graveyard.", [
      lp('me', 0, { equalTo: 'atk', ofSelf: true, sign: -1, ownDamage: true }), lp('opponent', 0, { equalTo: 'atk', ofSelf: true, sign: -1 })], { trigger: GY, destroyed: true, cause: 'effect', byOpponent: true, from: [GY] })]),
  'Vehicroid Connection Zone': { effects: [spell('Fusion Summon 1 "Vehicroid" Fusion Monster from your Extra Deck, using monsters from your hand or field as Fusion Materials, and if you do, it cannot be destroyed by card effects, and its effects cannot be negated.', [
    { do: 'fusion', filter: { kind: 'monster', frame: 'fusion', named: 'Vehicroid' }, materials: { from: ['hand', 'monsters'], side: 'mine' }, effectProof: true }])] },
  'Destruction Punch': { effects: [effect('If the ATK of an attacking monster your opponent controls is lower than the DEF of the attacked Defense Position monster you control, destroy the attacking monster at the end of the Damage Step.', [
    destroy(battled())], { from: ['spelltraps'], whenText: "when an opponent's monster attacked a Defense Position monster you control whose DEF is higher than its ATK, after damage calculation" })] },
};
