// The last cards the audit of 1 January 2027 found.
import { effect, pick, summon, once } from './kit.js';

export default {
  // Nothing records what an opponent's effect targets, so its player says whether it was this card.
  'Hieratic Dragon of Nuit': { effects: [effect("Once per turn, during either player's turn, when this face-up card on the field is targeted by a Spell Card, Trap Card, or card effect: Special Summon 1 Dragon-Type Normal Monster from your hand, Deck, or Graveyard, and make its ATK and DEF 0.", [
    summon(pick(['hand', 'deck', 'graveyard'], 'mine', { kind: 'monster', race: 'Dragon', frame: 'normal' }), null, { zero: { atk: true, def: true } })], {
    ...once(), timing: { turn: null }, whenText: 'when this face-up card is targeted by a Spell, Trap or card effect' })] },
};
