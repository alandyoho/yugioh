// The last three: turn counts moved on, and a duel that ends this turn (Convulsion of Nature is a rule: duelDecks.js).
import { SELF, pick, all, move, summon, spell, some } from './kit.js';

const M = { kind: 'monster' }, CARD = { kind: 'card' };
export default {
  // The counts themselves: top-rules.js turnTheClock.
  'Pyro Clock of Destiny': some(['Move the turn count forward by 1 turn', 'The turn in which this card is activated continues'], [
    spell('Move the turn count forward by 1 turn. The turn in which this card is activated continues as normal.', [
      { do: 'lockSelf', kind: 'pyroClock', say: 'Move the turn count of every card that counts turns forward by 1' }])]),
  // Who wins in the End Phase: top-rules.js lastTurnResult.
  'Last Turn': some(["This card can only be activated during your opponent's turn", 'Select 1 monster on your side', 'After that, your opponent selects', '(Any Battle Damage', 'The player whose monster remains', 'Any other case results'], [
    spell("Select 1 monster on your side of the field and send all other cards on the field and in both hands to the Graveyard. After that, your opponent Special Summons 1 monster from their Deck in face-up Attack Position and attacks your selected monster (no Battle Damage). The player whose monster remains alone on the field at the End Phase wins the Duel; any other case is a DRAW.", [
      { do: 'mark', pick: pick('monsters', 'mine', M), set: { lastTurn: true }, say: 'Select 1 monster you control: every other card on the field and in both hands goes to the Graveyard' },
      move(all(['monsters', 'spelltraps', 'hand'], 'either', CARD, { notLast: true, notSelf: true }), 'graveyard', { say: 'Send all other cards on the field and in both hands to the Graveyard' }),
      { do: 'theirStep', patient: true, step: summon(pick('deck', 'mine', M), 'attack', { say: 'Special Summon 1 monster from your Deck in Attack Position: it attacks the monster left on the field' }) },
      { do: 'lastTurn', say: 'It attacks your monster; whoever has the only monster in the End Phase wins the Duel' }], { timing: { turn: 'opponent' }, boardNeeds: [{ lpMax: 1000 }] })]),
};
