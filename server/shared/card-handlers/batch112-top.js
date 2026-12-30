// Round 59: effects that last while a monster stays, and ones that lend or take away a Summon.
import { SELF, pick, target, all, move, summon, spell, effect, some } from './kit.js';

const GY = 'graveyard', M = { kind: 'monster' }, UP = { kind: 'monster', faceUp: true }, CARD = { kind: 'card' };
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const mark = (p, set, say, more = {}) => ({ do: 'mark', ...(p === 'self' ? { self: true } : { pick: p }), set, say, ...more });
const HELD = ['hand', 'monsters', 'spelltraps'];

export default {
  'Arcana Force XXI - The World': some(['When this card is Summoned: Toss'], [
    effect('When this card is Summoned: Toss a coin and apply the result while it is face-up on the field.', [{ do: 'coin', times: 1, atLeast: 1, wrong: true },
      mark('self', { arcana: 'heads' }, "Heads: during your End Phase, you can send 2 monsters you control to the Graveyard to skip your opponent's next turn", { coinRight: true }),
      mark('self', { arcana: 'tails' }, "Tails: during your opponent's Draw Phase, the top card of their Graveyard goes to their hand", { coinWrong: true })], { trigger: 'summoned', how: 'any' }),
    effect("During your End Phase, you can send 2 monsters you control to the Graveyard to skip your opponent's next turn.", [
      move(pick('monsters', 'mine', M, { n: 2 }), GY, { cost: true }), { do: 'turnLock', kind: 'skipTurn', theirs: true, turns: [1], say: "Skip your opponent's next turn" }],
    { trigger: 'phase', phase: 'end', turn: 'mine', ownNeeds: { arcana: 'heads' }, boardNeeds: [{ side: 'mine', min: 2, filter: M }] })]),
  'Moon Dance Ritual': some(['Activate this card by targeting 1 WIND Xyz Monster'], [
    spell('Activate this card by targeting 1 WIND Xyz Monster you control that has no Xyz Materials.', [
      { do: 'choose', pick: target('mine', { frame: 'xyz', attribute: 'WIND', noMaterial: true }) },
      mark('self', { danceWith: 'last', danceTurn: 'turn' }, 'While that monster is on the field, the effects of all face-up monsters are negated')])]),
  'Xyz Encore': some(['Target 1 face-up Xyz Monster your opponent controls that has Xyz Material', 'Their Levels are reduced by 1'], [
    spell('Target 1 face-up Xyz Monster your opponent controls that has Xyz Material; detach all Xyz Materials from it and return it to the Extra Deck, then Special Summon as many of those monsters as possible from the Graveyard to your opponent\'s side of the field in face-up Defense Position, with their Levels reduced by 1.', [
      move(target('theirs', { frame: 'xyz', hasMaterial: true }), 'deck', { say: 'Return 1 Xyz Monster your opponent controls that has Xyz Material to the Extra Deck' }),
      summon(pick(GY, 'theirs', M, { all: true, materialsOfLast: true }), 'defense', { toTheirs: true, levelOnSummon: -1, ifDone: true, say: "Special Summon its Xyz Materials to your opponent's field in Defense Position, with their Levels reduced by 1" })])]),
  'Bubble Crash': some(['When any player has 6 or more cards', 'This card can only be activated when any player has 6'], [
    spell('Activate only when a player has 6 or more cards on the field and/or in their hand. Each player sends cards to the Graveyard until they have 5.', [
      move(pick(HELD, 'mine', CARD, { heldTo: 5 }), GY, { say: 'Send cards from your hand and field to the Graveyard until you have 5' }),
      move(pick(HELD, 'theirs', CARD, { heldTo: 5, theirChoice: true }), GY, { say: 'Your opponent sends cards from their hand and field to the Graveyard until they have 5' })], { ownNeeds: { someoneHolds: 6 } })]),
  'Force Resonator': some(['You can send this face-up card you control to the Graveyard, then target'], [
    effect('You can send this face-up card you control to the Graveyard, then target 1 face-up monster you control; if it attacks this turn, your opponent cannot activate cards or effects that target a monster until the end of the Damage Step.', [
      move(SELF, GY, { cost: true }), mark(target('mine', {}), { forceTurn: 'turn' }, "If it attacks this turn, your opponent can't activate cards or effects that target a monster")], MAIN)]),
};
