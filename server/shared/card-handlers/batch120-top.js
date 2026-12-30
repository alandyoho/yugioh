// Cards the reader can't work out from their text (round 67).
import { DECLARED, all, destroy, move, pick, some, spell } from './kit.js';

const GY = 'graveyard', M = { kind: 'monster' }, UP = { kind: 'monster', faceUp: true };
const NOT_SAID = { ...M, notAttribute: DECLARED };

export default {
  Earthshaker: some(['Select 2 Monster Card Attributes', 'Your opponent then selects 1 of the 2 Attributes'], [
    spell('Select 2 Attributes. Your opponent then selects 1 of them, and all face-up monsters with that Attribute are destroyed.', [
      { do: 'declare', what: 'attribute', any: true, times: 2 },
      { do: 'theyPickAttribute', of: 'said', ask: 'Choose 1 of these Attributes. All face-up monsters with it are destroyed.', say: 'Your opponent selects 1 of the 2 Attributes' },
      destroy(all('monsters', 'either', { ...UP, attribute: DECLARED }), { say: 'Destroy all face-up monsters with that Attribute' })])]),
  'Battle of the Elements': some('If all monsters on the field are face-up: Both players send', [
    spell('If all monsters on the field are face-up: Each player keeps the monsters of 1 Attribute they control, and sends the others to the Graveyard.', [
      { do: 'declare', what: 'attribute', own: true },
      move(all('monsters', 'mine', NOT_SAID), GY, { say: 'Send your monsters with other Attributes to the graveyard' }),
      { do: 'theyPickAttribute', of: 'theirs', ask: 'Choose the Attribute to keep. Your other monsters go to the graveyard.', say: 'Your opponent chooses the Attribute they keep' },
      move(all('monsters', 'theirs', NOT_SAID), GY, { say: 'Their monsters with other Attributes go to the graveyard' })],
    { boardNeeds: [{ side: 'either', none: true, filter: { ...M, faceDown: true } }, { side: 'either', min: 2, filter: UP }] })]),
  'Final Fusion': some("During either player's Battle Step", [
    spell("When a Fusion Monster you control battles an opponent's Fusion Monster: Target both; negate the attack, and each player takes damage equal to their combined ATK.", [
      { do: 'choose', pick: pick('monsters', 'either', { ...UP, gained: true }, { n: 2, target: true }), say: 'Target both Fusion Monsters' },
      { do: 'negateAttack' },
      { do: 'lp', who: 'opponent', amount: 0, liveSum: true, say: "Your opponent takes damage equal to both monsters' combined ATK" },
      { do: 'lp', who: 'me', amount: 0, liveSum: true, say: "You take damage equal to both monsters' combined ATK" }],
    { whenText: "when a Fusion Monster you control battles an opponent's Fusion Monster" })]),
  Darkfall: some('When your opponent Special Summons 2 or more face-up monsters', [
    spell("When your opponent Special Summons 2 or more face-up monsters at the same time: Send them to the Graveyard, then all monsters with their names in your opponent's hand and Deck.", [
      move(all('monsters', 'theirs', { ...UP, gained: true }), GY, { say: 'Send those monsters to the graveyard' }),
      { do: 'theirStep', step: move({ ...all(['hand', 'deck'], 'mine', M), namesOfLast: true }, GY), say: 'Your opponent sends all monsters with those names in their hand and Deck to the graveyard' }],
    { whenText: "when 2 or more monsters are Special Summoned to your opponent's side of the field at the same time" })]),
};
