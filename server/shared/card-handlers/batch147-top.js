// Cards outside saved Decks that the audit of 1 January 2027 found: effects that were never offered or carried out.
import { SELF, pick, battled, move, summon, effect, lp, some } from './kit.js';

const M = { kind: 'monster' };
const GY = 'graveyard';
const GRAVE = { ...SELF, from: [GY] };
const theirs = (text, steps) => effect(`If this card is discarded from your hand to your Graveyard by an opponent's card effect: ${text}`, steps, { from: [GY], trigger: 'graveyard', fromHand: true, byOpponent: true });
const mine = (text, steps) => effect(`If this card is discarded to the Graveyard by a card effect: ${text}`, steps, { from: [GY], trigger: 'graveyard', fromHand: true, byMe: true });
const back = (text, more) => effect(`${text}: Return 1 monster on your opponent's side of the field to the hand.`, [move(pick('monsters', 'theirs', M), 'hand')], more);

export default {
  // The Dark World monsters do more when an opponent's effect discards them.
  'Broww, Huntsman of Dark World': { effects: [theirs('Draw 2 cards.', [{ do: 'draw', n: 2 }]), mine('Draw 1 card.', [{ do: 'draw', n: 1 }])] },
  'Lucent, Netherlord of Dark World': { effects: [
    theirs('Special Summon it from the Graveyard, then you can Special Summon 1 Fiend-Type monster from your Deck.', [summon(GRAVE), summon(pick('deck', 'mine', { ...M, race: 'Fiend' }), null, { optional: true })]),
    mine('Special Summon it from the Graveyard.', [summon(GRAVE)])] },
  'Sillva, Warlord of Dark World': { effects: [
    theirs('Special Summon it from the Graveyard, then your opponent returns exactly 2 cards from their hand to the bottom of their Deck.', [
      summon(GRAVE), { do: 'theirStep', step: move(pick('hand', 'mine', { kind: 'card' }, { n: 2 }), 'deck', { bottom: true, say: 'Return 2 cards from your hand to the bottom of your Deck' }), say: 'Your opponent returns 2 cards from their hand to the bottom of their Deck' }]),
    mine('Special Summon it from the Graveyard.', [summon(GRAVE)])] },
  // A Flip Summon changes it from Defense to Attack Position too.
  'Crass Clown': { effects: [
    back('When this card is changed from Defense Position to Attack Position', { whenText: 'when this card is changed from Defense Position to Attack Position' }),
    back('When this card is Flip Summoned', { trigger: 'summoned', how: 'flip' })] },
  'Moon Dragon Quilla': some('If this card is targeted for an attack', [
    effect("If this card is targeted for an attack: Gain LP equal to half the attacking monster's ATK.", [{ do: 'choose', pick: battled(M) }, lp('me', 0, { equalTo: 'atk', half: true, sign: 1 })], { trigger: 'attackTargeted', noResponse: true })]),
};
