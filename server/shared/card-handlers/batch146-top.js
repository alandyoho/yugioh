// Cards outside saved Decks that the audit of 1 January 2027 found: conditions that weren't checked.
import { SELF, pick, move, summon, effect, destroy, some } from './kit.js';

const M = { kind: 'monster' };
const HAND = { ...SELF, from: ['hand'] };
const GRAVE = { ...SELF, from: ['graveyard'] };
const goldd = 'If this card is discarded to the Graveyard by a card effect';
const discarded = { from: ['graveyard'], trigger: 'graveyard', fromHand: true };

export default {
  // Only an opponent's card effect lets it destroy.
  'Goldd, Wu-Lord of Dark World': { effects: [
    effect("If this card is discarded from your hand to your Graveyard by an opponent's card effect: You can target up to 2 cards your opponent controls; Special Summon this card from the Graveyard, then destroy those targets (if any).", [
      summon(GRAVE), destroy(pick(['monsters', 'spelltraps'], 'theirs', { kind: 'card' }, { n: 2, upTo: true }), { optional: true })], { ...discarded, byOpponent: true }),
    effect(`${goldd}: Special Summon this card from the Graveyard.`, [summon(GRAVE)], { ...discarded, byMe: true })] },
  // Their own Summons from the hand.
  'The Dark Creator': some('Must first be Special Summoned', [
    effect('You can Special Summon this card (from your hand) by having 5 or more DARK monsters in your Graveyard while you control no monsters.', [summon(HAND)],
      { from: ['hand'], boardNeeds: [{ pile: 'graveyard', min: 5, filter: { ...M, attribute: 'DARK' } }, { side: 'mine', none: true, filter: M }] })]),
};
