// Cards the reader can't work out from their text (round 76).
import { MANY, destroy, effect, lp, move, once, pick, some, spell, summon } from './kit.js';

const M = { kind: 'monster' }, UP = { kind: 'monster', faceUp: true }, GY = 'graveyard', cost = { cost: true };
const WATER = { ...UP, attribute: 'WATER' }, FIRE = { ...UP, attribute: 'FIRE' };

export default {
  'Catapult Zone': some('Once per turn, if a monster you control would be destroyed by battle', [
    effect('Once per turn, if a monster you control would be destroyed by battle, you can send 1 Rock-Type monster from your Deck to the Graveyard instead.', [
      move(pick('deck', 'mine', { ...M, race: 'Rock' }), GY, { ...cost, say: 'Send 1 Rock monster from your Deck to the graveyard' }), { do: 'battleMod', mod: 'safe', say: "Your monster isn't destroyed by this battle" }],
    { from: ['spelltraps'], trigger: 'damageCalc', dcZones: ['spelltraps'], dcWouldDie: true, ...once() })]),
  'Serpentine Princess': some(['If this face-up card is returned from the field to your Deck', 'Then shuffle your Deck'], [
    effect('If this face-up card is returned from the field to your Deck, Special Summon 1 Level 3 or lower monster from your Deck.', [
      summon(pick('deck', 'mine', { ...M, levelMax: 3 }))], { from: ['deck'], whenText: 'if this face-up card is returned from the field to your Deck', noResponse: true })]),
  'Trap of Darkness': some('If your LP is 3000 or less', [
    spell('If your LP is 3000 or less: Pay 1000 LP, then target 1 Normal Trap in your GY, except "Trap of Darkness"; this card\'s effect becomes that target\'s activated effect, then banish that target.', [
      { do: 'choose', pick: pick(GY, 'mine', { kind: 'trap', sub: 'Normal', notNames: ['Trap of Darkness'] }, { target: true, copyable: true }) }, lp('me', -1000, cost),
      { do: 'copyChosen', thenBanish: true, say: "This card's effect becomes that Trap's, then banish that Trap" }], { boardNeeds: [{ lpMax: 3000 }] })]),
  'Life Absorbing Machine': some('During your Standby Phase', [
    spell('During your Standby Phase: Gain Life Points equal to half of the total Life Points you paid during your last turn.', [
      lp('me', 0, { halfPaidLastTurn: true, say: 'Gain half of the Life Points you paid during your last turn' })], { trigger: 'phase', phase: 'standby', turn: 'mine', noResponse: true, paidLastTurn: true })]),
  'Royal Writ of Taxation': some(["Activate only during your opponent's Standby Phase", "Select 1 random card from your opponent's hand", 'Unless the selected card', 'If the selected card'], [
    spell("Activate only during your opponent's Standby Phase. Look at 1 random card in your opponent's hand. At the end of your next turn: 1000 damage to you if a card with that name was Normal Summoned or activated, otherwise to your opponent.", [
      { do: 'peekHand', keep: true, say: "Look at 1 random card in your opponent's hand" },
      { do: 'later', at: 'end', whose: 'mine', nth: 1, kind: 'writ', amount: 1000, say: 'At the end of your next turn: 1000 damage to you if a card with that name was Normal Summoned or activated, otherwise to your opponent' }],
    { timing: { turn: 'opponent', phases: ['standby'] }, handNeeds: { theirs: 1 } })]),
  'High Tide on Fire Island': some(['If you control a Level 7 or higher WATER or FIRE monster', 'WATER: Special Summon', 'FIRE: Destroy 1 monster'], [
    spell('If you control a Level 7 or higher WATER or FIRE monster: Apply the effects for the Attributes of monsters you control, in sequence.', [
      summon(pick(GY, 'mine', { ...M, attribute: 'WATER' }, { n: MANY, paidThisTurn: true }), null, { ifControl: WATER, say: 'WATER: Special Summon as many WATER monsters as possible that were sent to the graveyard to activate monster effects this turn' }),
      destroy(pick('monsters', 'mine', M), { ifControl: WATER, ifMoved: true, say: 'Destroy 1 monster you control' }),
      destroy(pick('monsters', 'either', M), { ifControl: FIRE, say: 'FIRE: Destroy 1 monster on the field' }),
      move(pick('hand', 'mine', { kind: 'card' }), GY, { ifMoved: true, discard: true, say: 'Discard 1 card' })],
    { boardNeeds: [{ side: 'mine', min: 1, filter: { ...UP, levelMin: 7, anyOf: [{ attribute: 'WATER' }, { attribute: 'FIRE' }] } }] })]),
};
