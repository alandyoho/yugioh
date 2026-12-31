// Cards the reader can't work out from their text (round 72).
import { effect, once, some } from './kit.js';

export default {
  Maharaghi: some(['If this card is Normal Summoned or flipped face-up: Look at 1 card'], [
    effect('If this card was Normal Summoned or flipped face-up: During your next Draw Phase, before you draw, look at the top card of your Deck and return it to the top or the bottom of your Deck.', [
      { do: 'orderTop', n: 1, askEnd: true, say: 'Look at the top card of your Deck and return it to the top or the bottom' }],
    { from: ['hand', 'monsters'], trigger: 'phase', phase: 'draw', turn: 'mine', ownNeeds: { markBefore: 'foresaw' } })]),
  'Goblin Circus': some(['Once per turn, during your End Phase: Reveal the bottom card'], [
    effect('Once per turn, during your End Phase: Reveal the bottom card of your Deck, then place it on the top of the Deck or banish it face-down.', [
      { do: 'bottomCard', say: 'Reveal the bottom card of your Deck, then place it on top or banish it face-down' }],
    { from: ['spelltraps'], trigger: 'phase', phase: 'end', turn: 'mine', ...once() })]),
};
