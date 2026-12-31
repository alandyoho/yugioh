// Turn-long Spells and Traps about banishing, and the sphinx that answers two others' destruction.
import { effect, spell, pick, move, summon, stats, lp, some } from './kit.js';

const GY = 'graveyard';
const C = { kind: 'card' };
const mirror = (where, text, p) => effect(text, [move(p, 'banished')], { from: [GY], whenText: `when a card ${where} is removed from play by an opponent's Effect Monster while "Mirror of the Ice Barrier" applies` });
const forTurn = (kind, say) => ({ do: 'lockSelf', kind, say });

export default {
  // The lock 'mirrorIce', then one offer for each place a card was banished from (moments.js).
  'Mirror of the Ice Barrier': some(['During this turn, each time a card', 'If a card in your hand is removed', 'If a card you control is removed', 'If a card in your Graveyard is removed'], [
    spell("During this turn, each time your cards are removed from play by the effect of an opponent's Effect Monster, you can remove up to 2 of your opponent's from play.", [forTurn('mirrorIce', "This turn, when an opponent's Effect Monster banishes your cards, you can banish up to 2 of theirs from the same place")]),
    mirror('in your hand', "Remove from play up to 2 random cards in your opponent's hand.", pick('hand', 'theirs', C, { n: 2, upTo: true, random: true })),
    mirror('you control', 'Remove from play up to 2 cards your opponent controls.', pick(['monsters', 'spelltraps'], 'theirs', C, { n: 2, upTo: true })),
    mirror('in your Graveyard', "Remove from play up to 2 cards in your opponent's Graveyard.", pick(GY, 'theirs', C, { n: 2, upTo: true }))]),
  // The lock 'spiritElimination': whoever carries out a banish picks the substitutes first (the phone's spiritSwap).
  'Spirit Elimination': some(['When monsters in the Graveyard are removed from play', 'This card remains active until', 'The substitutes remain removed'], [
    spell('Until the end of this turn, when monsters in your Graveyard would be removed from play, remove monsters on your side of the field from play as substitutes.', [forTurn('spiritElimination', 'This turn, monsters you control are banished as substitutes for monsters in your graveyard')])]),
  // The lock 'chainMaterial': the phone's Fusion Summon offers it.
  'Chain Material': some(['Any time you Fusion Summon a monster this turn', 'You cannot attack during the turn', 'If you used this effect for a Fusion Summon'], [
    spell('Any time you Fusion Summon a monster this turn, you can banish its materials from your side of the field, Deck, hand or Graveyard; that Fusion Monster is destroyed during the End Phase. You cannot attack this turn.', [
      forTurn('chainMaterial', 'This turn, you can banish Fusion Materials from your field, Deck, hand or graveyard'), { do: 'turnLock', kind: 'noAttack', say: "You can't attack this turn" }])]),
  // Its Summon is Andro Sphinx's follow-up below (it may still be in the Deck).
  'Theinen the Great Sphinx': some(['When this card is Special Summoned: By paying'], [
    effect('When this card is Special Summoned: You can pay 500 LP; it gains 3000 ATK until the end of this turn.', [lp('me', -500, { cost: true }), stats('self', 3000, 0, 'turn')], { trigger: 'summoned', how: 'special' })]),
};
export const theinen = effect('When both "Andro Sphinx" and "Sphinx Teleia" you control are destroyed at the same time: You can pay 500 LP; Special Summon 1 "Theinen the Great Sphinx" from your hand or Deck.', [
  lp('me', -500, { cost: true, ifOwns: 'Theinen the Great Sphinx' }), summon(pick(['hand', 'deck'], 'mine', { kind: 'monster', names: ['Theinen the Great Sphinx'] }), null, { ifOwns: 'Theinen the Great Sphinx' })],
{ from: [GY, 'banished'], whenText: 'when this card and "Sphinx Teleia" you control are destroyed at the same time', needsOwned: 'Theinen the Great Sphinx' });
