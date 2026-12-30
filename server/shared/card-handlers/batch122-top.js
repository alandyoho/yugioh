// Cards the reader can't work out from their text (round 69).
import { DECLARED, all, effect, move, pick, some, spell, stats, summon } from './kit.js';

const GY = 'graveyard', CARD = { kind: 'card' }, M = { kind: 'monster' }, UP = { kind: 'monster', faceUp: true };
const SOULED = all('monsters', 'either', { ...UP, markedAs: 'souled' });

export default {
  "Gravekeeper's Oracle": some(['This card gains ATK equal to the combined Levels', 'Destroy all Set monsters your opponent controls', 'All monsters your opponent controls lose 2000'], [
    effect('When this card is Tribute Summoned: You can activate any of its 3 effects, up to the number of "Gravekeeper\'s" monsters Tributed for it.', [
      { do: 'iChoose', upToTributed: "Gravekeeper's", say: 'Choose its effects, up to the number of "Gravekeeper\'s" monsters Tributed', options: ['Gains ATK equal to the combined Levels of its Tributes x 100', 'Destroy all Set monsters your opponent controls', 'All monsters your opponent controls lose 2000 ATK and DEF'], steps: [
        [stats('self', 0, 0, null, { perTributeLevel: 100, say: 'This card gains ATK equal to the combined Levels of its Tributes x 100' })],
        [move(all('monsters', 'theirs', { ...M, faceDown: true }), GY, { destroy: true, say: 'Destroy all Set monsters your opponent controls' })],
        [stats(all('monsters', 'theirs', UP), -2000, -2000, null, { say: 'All monsters your opponent controls lose 2000 ATK and DEF' })]] }],
    { trigger: 'summoned', how: 'tribute', ownNeeds: { tributedWith: { named: "Gravekeeper's" } } })]),
  'Common Soul': some(['Select 1 face-up monster on the field', 'Special Summon 1 "Neo-Spacian" monster', 'The selected monster gains ATK', 'When this card is removed from the field'], [
    spell('Select 1 face-up monster on the field. Special Summon 1 "Neo-Spacian" monster from your hand to that side of the field; the selected monster gains ATK equal to its ATK.', [
      { do: 'mark', pick: pick('monsters', 'either', UP, { target: true }), set: { souled: true }, say: 'Select 1 face-up monster on the field' },
      summon(pick('hand', 'mine', { ...M, named: 'Neo-Spacian' }), null, { toOwnerOfLast: true, tiedTo: 'hand', say: 'Special Summon 1 "Neo-Spacian" monster from your hand to the same side of the field' }),
      stats(SOULED, 0, 0, null, { atkOfCardLast: true, say: "The selected monster gains ATK equal to that monster's ATK" }),
      { do: 'mark', pick: SOULED, set: { souled: null }, say: 'It keeps that ATK' }], { boardNeeds: [{ side: 'either', min: 1, filter: UP }, { pile: 'hand', min: 1, filter: { ...M, named: 'Neo-Spacian' } }] })]),
  'Reversal Quiz': some(['Send all cards in your hand and on your side of the field', 'Call the type of card', 'If you call it right'], [
    spell("Send all cards in your hand and on your side of the field to the Graveyard. Call the type of the top card of your Deck; if you're right, exchange Life Points with your opponent.", [
      move(all(['hand', 'monsters', 'spelltraps'], 'mine', CARD, { notSelf: true }), GY, { say: 'Send all cards in your hand and on your field to the graveyard' }),
      { do: 'declare', what: 'kind', say: 'Call Monster, Spell or Trap' },
      { do: 'excavateTop', n: 1, tally: true, filter: { kind: DECLARED }, rest: 'top', say: 'Reveal the top card of your Deck' },
      { do: 'swapLp', ifDone: true, say: "If you called it right, exchange Life Points with your opponent" }])]),
  'Raging Cloudian': some(['When a "Cloudian" monster you control is destroyed by its own effect', 'It cannot be changed to Defense Position'], [
    spell('When a "Cloudian" monster you control is destroyed by its own effect and sent to the Graveyard: Special Summon 1 of those monsters in Attack Position and place 1 Fog Counter on it.', [
      summon(pick(GY, 'mine', { ...M, named: 'Cloudian', gained: true }), 'attack', { markOnSummon: { fogHeld: true } }),
      { do: 'counter', n: 1, kind: 'Fog', pick: pick('monsters', 'mine', { ...UP, named: 'Cloudian', arrived: true, markedAs: 'fogHeld' }), say: 'Place 1 Fog Counter on it' }],
    { whenText: 'when a "Cloudian" monster you control is destroyed by its own effect and sent to the Graveyard' })]),
};
