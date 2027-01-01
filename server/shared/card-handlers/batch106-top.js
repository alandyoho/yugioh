// Round 53: protections that last a turn or two, cards that watch what's drawn or discarded, and
// traps that look at a whole column or follow two monsters.
import { pick, move, summon, lp, effect, spell, some } from './kit.js';

const GY = 'graveyard', M = { kind: 'monster' }, UP = { kind: 'monster', faceUp: true }, CARD = { kind: 'card' };
const mark = (p, set, say, more = {}) => ({ do: 'mark', ...(p === 'self' ? { self: true } : { pick: p }), set, say, ...more });
const choose = (p, say, more = {}) => ({ do: 'choose', pick: p, say, ...more });

export default {
  'Lineage of Destruction': some(['Activate only during a turn in which you destroyed a Defense', 'Select 1 Level 8 monster you control', 'During this turn, the selected monster can attack twice'], [
    spell('During a turn in which you destroyed a Defense Position monster your opponent controlled: Select 1 Level 8 monster you control; it can attack twice this turn.', [
      { do: 'attackTwice', pick: pick('monsters', 'mine', { ...UP, level: 8 }, { target: true }) }], { ownNeeds: { brokeDefense: true } })]),
  'Timidity': some(['Neither player can destroy Set Spell and Trap Cards'], [
    spell("Neither player can destroy Set Spell and Trap Cards on the field until your opponent's next End Phase.", [mark('self', { timidTurn: 'turn' }, "Set Spells and Traps can't be destroyed until your opponent's next End Phase")])]),
  "Pikeru's Second Sight": some(["Until your opponent's second End Phase"], [
    spell("Until your opponent's second End Phase, your opponent shows you all cards that they draw.", [mark('self', { seerTurn: 'turn' }, "Your opponent shows the cards they draw until their second End Phase")])]),
  'Counterforce': some(["When a monster's attack is negated that targeted"], [
    spell("When a monster's attack is negated that targeted a face-up Attack Position monster: Inflict damage to your opponent equal to the difference in ATK between the 2 monsters.", [
      lp('opponent', 0, { momentGap: -1, say: 'Your opponent takes damage equal to the difference in ATK between the 2 monsters' })], { whenText: "when a monster's attack is negated that targeted a face-up Attack Position monster" })]),
  'Inherited Fortune': some(['Activate during the turn a face-up "Fortune Lady"', 'Special Summon up to 2 "Fortune Lady" monsters'], [
    spell('Activate during the turn a face-up "Fortune Lady" monster you control was destroyed: Special Summon up to 2 "Fortune Lady" monsters from your hand during your next Standby Phase.', [
      mark('self', { fortuneTurn: 'turn' }, 'You can Special Summon up to 2 "Fortune Lady" monsters from your hand during your next Standby Phase')], { ownNeeds: { destroyedNow: { ...M, named: 'Fortune Lady' } } }),
    effect('During your next Standby Phase: Special Summon up to 2 "Fortune Lady" monsters from your hand.', [summon(pick('hand', 'mine', { ...M, named: 'Fortune Lady' }, { n: 2, upTo: true }))],
      { from: [GY], trigger: 'phase', phase: 'standby', turn: 'mine', noResponse: true, ownNeeds: { markLast: 'fortuneTurn' } })]),
  'Ghostrick Vanish': some(['Reveal 1 "Ghostrick" monster in your hand'], [
    spell('Reveal 1 "Ghostrick" monster in your hand; this turn, "Ghostrick" cards you control, and face-down Defense Position monsters you control, cannot be targeted by, or be destroyed by, card effects.', [
      choose(pick('hand', 'mine', { ...M, named: 'Ghostrick' }), 'Reveal 1 "Ghostrick" monster in your hand', { reveal: true }),
      mark('self', { vanishTurn: 'turn' }, "This turn, your \"Ghostrick\" cards and face-down monsters can't be targeted or destroyed by card effects", { ifDone: true })])]),
  'Cloak and Dagger': some(['Declare 1 Monster Card name', 'Declare 1 Monster Card name.'], [
    spell('Declare 1 Monster Card name.', [{ do: 'declareAny', say: 'Declare 1 Monster Card name: if your opponent Summons it or flips it face-up, it is banished with this card' }], { whileUp: true })]),
  'Widespread Dud': some(['Select 2 face-up Attack Position monsters'], [
    spell('Select 2 face-up Attack Position monsters on the field.', [mark(pick('monsters', 'either', { ...UP, attackPosition: true }, { n: 2 }), { dudBy: 'self' }, 'Select 2 face-up Attack Position monsters: when one leaves the field, this card is destroyed, and the other with it')], { whileUp: true })]),
  'Blasting Fuse': some(["Activate only when all zones of this card's column", "When all zones of this card's column", 'Destroy all cards in this column'], [
    spell("Activate only when all zones of this card's column are occupied. Destroy all cards in this column.", [
      move(pick(['monsters', 'spelltraps'], 'either', CARD, { all: true, ownColumn: true }), GY, { destroy: true, say: "Destroy all cards in this card's column" })], { ownNeeds: { columnFull: true } })]),
  'Armageddon Designator': some(['Banish 1 card from your hand; neither player can activate'], [
    spell('Banish 1 card from your hand; neither player can activate cards, or the effects of cards, with that name for the rest of this Duel.', [
      move(pick('hand', 'mine', CARD), 'banished'), mark('self', { doomedName: 'nameOfLast' }, "Neither player can use cards with that name for the rest of this Duel", { ifDone: true })])]),
};
