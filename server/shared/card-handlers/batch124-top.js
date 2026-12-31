// Cards the reader can't work out from their text (round 71).
import { all, effect, move, once, pick, some, spell, summon } from './kit.js';

const GY = 'graveyard', M = { kind: 'monster' }, UP = { kind: 'monster', faceUp: true }, CARD = { kind: 'card' };
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const BLESSED = { ...UP, markedAs: 'blessed' };
const showWind = { do: 'choose', pick: pick('hand', 'mine', { ...M, attribute: 'WIND', levelMin: 1 }), reveal: true, cost: true, say: 'Reveal 1 WIND monster in your hand' };

export default {
  'Contact Out': some(['Return 1 "Neos" Fusion Monster', 'If all the Fusion Material Monsters listed'], [
    spell('Return 1 "Neos" Fusion Monster you control to the Extra Deck. If all the Fusion Material Monsters listed on it are in your Deck, you can Special Summon them.', [
      move(pick('monsters', 'mine', { ...UP, named: 'Neos', frame: 'fusion' }), 'deck', { say: 'Return 1 "Neos" Fusion Monster you control to the Extra Deck' }),
      summon(pick('deck', 'mine', M, { listedSet: true }), null, { optional: true, ifDone: true, say: 'Special Summon all the Fusion Materials listed on it from your Deck' })])]),
  'Roll Out!': some(['Target 1 Union monster in your Graveyard'], [
    spell('Target 1 Union monster in your Graveyard; equip that target to a monster you control that would be an appropriate target for its effect.', [
      { do: 'choose', pick: pick('monsters', 'mine', UP, { hasUnion: true }), say: 'Choose the monster you control that a Union monster will be equipped to' },
      { do: 'equipTo', onLast: true, union: true, pick: pick(GY, 'mine', M, { target: true, unionFits: true }), say: 'Equip 1 Union monster in your graveyard to that monster' }])]),
  'Collected Power': some(['Target 1 face-up monster on the field; equip it', 'If any of those Equip Cards is now equipped'], [
    spell('Target 1 face-up monster on the field; equip it with all Equip Cards on the field. Destroy the ones now equipped to an incorrect target.', [
      { do: 'gatherEquips', pick: pick('monsters', 'either', UP, { target: true }), say: 'Equip 1 face-up monster with all Equip Cards on the field, and destroy the ones that are now on an incorrect target' }],
    { boardNeeds: [{ side: 'either', row: 'st', min: 1, filter: { kind: 'spell', sub: 'Equip', faceUp: true } }] })]),
  'Sylvan Blessing': some(['Place 1 card from your hand on either the top or bottom', 'It is unaffected by other card effects', 'Place it on either the top or bottom'], [
    spell('Place 1 card from your hand on either the top or bottom of the Deck, and if you do, Special Summon 1 "Sylvan" monster from your hand or Graveyard. It is unaffected by other card effects this turn.', [
      move(pick('hand', 'mine', CARD), 'deck', { askEnd: true, say: 'Place 1 card from your hand on the top or bottom of your Deck' }),
      summon(pick(['hand', GY], 'mine', { ...M, named: 'Sylvan' }), null, { ifDone: true, markOnSummon: { blessed: true } }),
      { do: 'unaffected', pick: all('monsters', 'mine', BLESSED), kinds: ['monster', 'spell', 'trap'], say: 'It is unaffected by other card effects this turn' }]),
    effect('During the End Phase: Place the monster this card Summoned on either the top or bottom of the Deck.', [
      move(pick('monsters', 'mine', BLESSED), 'deck', { askEnd: true, say: 'Place the Summoned monster on the top or bottom of your Deck' })],
    { from: [GY], trigger: 'phase', phase: 'end', turn: 'both', noResponse: true, boardNeeds: [{ side: 'mine', min: 1, filter: BLESSED }] })]),
  'Mystical Fairy Elfuria': some(['Once per turn: You can reveal 1 WIND monster'], [
    effect("Once per turn: You can reveal 1 WIND monster in your hand; until the end of your opponent's next turn, neither player can Xyz Summon using monsters with a different Level from it.", [showWind,
      { do: 'lockBoth', kind: 'xyzLevel', turns: [0, 1], extra: { level: 'ofLast' }, say: "Until the end of your opponent's next turn, only monsters with that Level can be used for an Xyz Summon" }], { ...once(), ...MAIN })]),
  'Ghost Fairy Elfobia': some(['Once per turn: You can reveal 1 WIND monster'], [
    effect("Once per turn: You can reveal 1 WIND monster in your hand; until the end of your opponent's next Main Phase 1, monsters with a higher Level cannot activate their effects.", [showWind,
      { do: 'lockBoth', kind: 'levelEffects', turns: [0, 1], extra: { level: 'ofLast', untilMain1: true }, say: "Until the end of your opponent's next Main Phase 1, monsters with a higher Level can't activate their effects" }], { ...once(), ...MAIN })]),
};
