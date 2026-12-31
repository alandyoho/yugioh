// Cards the reader can't work out from their text (round 75).
import { MANY, MOVED_N, SELF, effect, all, lp, move, pick, some, spell, summon, target } from './kit.js';

const M = { kind: 'monster' }, UP = { kind: 'monster', faceUp: true }, CARD = { kind: 'card' }, GY = 'graveyard';
const duston = { ...M, named: 'Duston' };

export default {
  'Battle-Scarred': some(['Select 1 Archfiend monster on your side', 'Your opponent also pays the same Life Points', 'If this card is removed from the field', 'When the selected monster is removed'], [
    spell('Select 1 Archfiend monster you control. Your opponent also pays the Life Points you pay for it in the Standby Phase. When either card leaves the field, the other is destroyed.', [
      { do: 'choose', tie: true, pick: target('mine', { named: 'Archfiend' }), say: 'Select 1 Archfiend monster you control: your opponent also pays the Life Points you pay for it in the Standby Phase' }])]),
  'Esper Girl': some(['When this removed from play card is Special Summoned', 'When this card is sent from the field to the Graveyard'], [
    effect('When this banished card is Special Summoned, banish the top card of your Deck, face-down.', [
      { do: 'tuckTop', say: 'Banish the top card of your Deck, face-down' }], { trigger: 'summoned', how: 'special', summonedFromBanished: true, noResponse: true }),
    effect('When this card is sent from the field to the Graveyard, add that banished card to your hand.', [
      move(pick('banished', 'mine', CARD, { tuckedBySelf: true }), 'hand', { say: 'Add the card this card banished to your hand' })], { from: [GY], trigger: 'graveyard', fromField: true, tuckedCard: true })]),
  'Uni-Horned Familiar': some(['When this face-up Defense Position card is selected', 'The attacking monster must attack', 'During your next Standby Phase'], [
    effect('When this face-up Defense Position card is selected as an attack target, you can banish 1 other monster you control to banish this card. The attacking monster must attack. During your next Standby Phase, this card returns to the field.', [
      move(pick('monsters', 'mine', M, { notSelf: true }), 'banished', { cost: true, say: 'Banish 1 other monster you control' }),
      { do: 'mark', pick: { attacker: true, from: ['monsters'], side: 'theirs', filter: {}, n: 1, all: false, upTo: false }, set: { mustAttackTurn: 'turn' }, say: 'The attacking monster must attack' },
      move(SELF, 'banished', { say: 'Banish this card' }),
      { do: 'later', at: 'standby', whose: 'mine', nth: 1, kind: 'toField', self: true, say: 'It returns to the field during your next Standby Phase' }],
    { whenText: 'when this Defense Position card is targeted for an attack', boardNeeds: [{ side: 'mine', min: 1, filter: M }] })]),
  'House Duston': some(['When this face-up card on the field is destroyed by your opponent'], [
    effect('When this face-up card on the field is destroyed by your opponent\'s card and sent to the Graveyard: You can Special Summon any "Duston" monsters from your hand and/or Deck, an equal number to each side of the field.', [
      summon(pick(['hand', 'deck'], 'mine', duston, { n: MANY, upTo: true, evenSplit: true }), null, { say: 'Special Summon "Duston" monsters from your hand or Deck to your field; as many go to your opponent\'s field next' }),
      summon(pick(['hand', 'deck'], 'mine', duston, { n: MOVED_N }), null, { toTheirs: true, ifDone: true, say: 'Special Summon as many "Duston" monsters to your opponent\'s field' })],
    { from: [GY], trigger: 'graveyard', fromField: true, destroyed: true, byOpponent: true, wasUp: true })]),
  "Don Thousand's Throne": some(["During each of your opponent's End Phases", 'When a "Number" monster you control is targeted'], [
    spell("During each of your opponent's End Phases: Gain 500 LP for each time you took battle damage this turn.", [
      lp('me', 0, { perHit: 500, say: 'Gain 500 LP for each time you took battle damage this turn' })], { trigger: 'phase', phase: 'end', turn: 'theirs', noResponse: true, wasHit: true }),
    spell('When a "Number" monster you control is targeted for an attack, except a "Number C" monster: You can send this card to the Graveyard; negate the attack, then Special Summon 1 "Number C" monster with the same number from your Extra Deck, using that monster as the material.', [
      move({ self: true, from: ['spelltraps'], side: 'mine', filter: {}, n: 1, all: false }, GY, { cost: true, say: 'Send this card to the graveyard' }), { do: 'negateAttack' },
      { do: 'choose', pick: { battled: true, from: ['monsters'], side: 'mine', filter: M, n: 1, all: false, upTo: false }, say: 'The attacked monster becomes the material' },
      { do: 'move', to: 'field', rankUp: { by: 0, any: true, sameNumber: true }, pick: pick('extraDeck', 'mine', { ...M, frame: 'xyz', named: 'Number C' }), say: 'Special Summon the "Number C" monster with the same number, using that monster as the material' }],
    { whenText: 'when a "Number" monster you control, except a "Number C" monster, is targeted for an attack' })]),
  'Major Riot': some(['You can activate this card when 1 or more of your monsters', 'Return all Monster Cards', 'Both you and your opponent then Special Summon'], [
    spell('When 1 or more of your monsters are returned from the field to your hand by your opponent\'s effect: Return all monsters on the field to the hand. Then each player Special Summons from their hand, in face-down Defense Position, as many monsters as returned from their field.', [
      move(all('monsters', 'either', M), 'hand', { say: 'Return all monsters on the field to the hand' }),
      { do: 'theirStep', step: summon(pick('hand', 'mine', M, { nReturned: 'theirs' }), 'set'), say: 'Your opponent Special Summons as many monsters from their hand in face-down Defense Position' },
      summon(pick('hand', 'mine', M, { nReturned: 'mine' }), 'set', { say: 'Special Summon as many monsters from your hand in face-down Defense Position' })],
    { whenText: "when a monster you control is returned to your hand by your opponent's effect" })]),
};
