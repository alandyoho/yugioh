// Two declarations at once: a Type and an Attribute.
import { pick, move, lp, DECLARED, effect, spell, some, once } from './kit.js';

const M = { kind: 'monster' };
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const BOTH = [{ do: 'declare', what: 'race', any: true, say: 'Declare 1 Monster Type' }, { do: 'declare', what: 'attribute', any: true, also: true, say: 'Declare 1 Attribute' }];
const SAID = { ...M, race: DECLARED, attribute: DECLARED };

export default {
  'Gishki Psychelone': some(['Once per turn: You can declare 1 Monster Type', 'Otherwise, return it'], [
    effect("Once per turn: You can declare 1 Monster Type and Attribute; look at 1 random card in your opponent's hand, and if it is a monster of the declared Type and Attribute, shuffle it into the Deck. Otherwise, return it to the hand.", [
      ...BOTH, { do: 'choose', pick: pick('hand', 'theirs', { kind: 'card' }, { random: true }), reveal: true, say: "Look at 1 random card in your opponent's hand" },
      move(pick('hand', 'theirs', SAID, { amongLast: true }), 'deck', { say: 'If it is of the declared Type and Attribute, shuffle it into the Deck' })], { ...once(), ...MAIN, handNeeds: { theirs: 1 } })]),
  'Abyssal Designator': some(['Pay 1000 Life Points', 'Declare a Type and an Attribute', 'Your opponent must send'], [
    spell('Pay 1000 Life Points. Declare a Type and an Attribute. Your opponent must send 1 monster with both the declared Type and Attribute from their hand or Deck to the Graveyard.', [
      lp('me', -1000, { cost: true }), ...BOTH,
      { do: 'theirStep', step: move(pick(['hand', 'deck'], 'mine', SAID), 'graveyard'), say: 'Your opponent sends 1 monster of that Type and Attribute from their hand or Deck to the graveyard' }])]),
};
