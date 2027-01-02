// Cards outside saved Decks that the audit of 1 January 2027 found: effects never offered when they should be.
import { SELF, effect, lp, move, pick, target, destroy, summon, some, once, elsewhere } from './kit.js';

const M = { kind: 'monster' }, GY = 'graveyard';
const worn = (text, steps) => effect(`When a monster you control that's equipped with this card is destroyed by battle, and this card is sent to the Graveyard, you can either: ${text}`, steps, { from: [GY], whenText: 'when the equipped monster is destroyed by battle and sent to the Graveyard', choice: 'necklace' });
// Once it Summoned itself: one for each kind of card the Counter Trap negated (duel.lastNegated).
const after = (kind, text, steps) => effect(`If this card Summoned itself and the Counter Trap negated a ${kind}: ${text}`, steps, { trigger: 'summoned', how: 'special', ownNeeds: { byOwnEffect: true, negatedKind: kind.split(' ')[0].toLowerCase() } });

export default {
  'Necklace of Command': { effects: [
    worn('Draw 1 card.', [{ do: 'draw', n: 1 }]),
    worn("Discard 1 random card from your opponent's hand.", [move(pick('hand', 'theirs', { kind: 'card' }, { random: true }), GY, { discard: true })])] },
  "Van'Dalgyon the Dark Dragon Lord": some(['If Summoned this way', 'Spell: Inflict', 'Trap: Target', 'Monster: Target'], [
    after('Spell', 'Inflict 1500 damage to your opponent.', [lp('opponent', -1500)]),
    after('Trap', 'Target 1 card your opponent controls; destroy it.', [destroy(pick(['monsters', 'spelltraps'], 'theirs', { kind: 'card' }, { target: true }))]),
    after('monster effect', 'Target 1 monster in your Graveyard; Special Summon it.', [summon(pick(GY, 'mine', M, { target: true }))])]),
  // Used from the hand in a Chain: activation-responses.js.
  'Winged Kuriboh LV9': elsewhere('Activate only as Chain Link 3 or higher'),
  'Achacha Chanbara': elsewhere("During either player's turn, when a card or effect is activated that will inflict damage"),
  // In place of the normal draw: normal-draw.js.
  'Freed the Matchless General': elsewhere('During your Draw Phase, instead of conducting your normal draw'),
  'Dark General Freed': elsewhere('During your Draw Phase, instead of conducting your normal draw'),
  'Destiny HERO - Dogma': some(['Must be Special Summoned'], [
    effect('Special Summon this card from your hand by Tributing 3 monsters, including at least 1 "Destiny HERO" monster.', [
      move(pick('monsters', 'mine', M, { n: 3, including: { ...M, named: 'Destiny HERO' }, includingWords: 'a "Destiny HERO" monster' }), GY, { cost: true, tribute: true }), summon({ ...SELF, from: ['hand'] })], {
      from: ['hand'], timing: { turn: 'mine', phases: ['main1', 'main2'] }, boardNeeds: [{ side: 'mine', min: 3, filter: M }, { side: 'mine', min: 1, filter: { ...M, named: 'Destiny HERO' } }] })]),
  // The negated monster's effect is offered at once. Its other effect: activation-responses.js.
  'Majestic Star Dragon': some(['Once per turn: You can target 1 face-up monster your opponent controls', 'During the End Phase: Target 1 "Stardust Dragon"'], [
    effect("Once per turn: You can target 1 face-up monster your opponent controls; negate its effects until the end of this turn, and you can activate 1 of its effects as this card's effect.", [
      { do: 'negate', pick: target('theirs'), untilEndOfTurn: true }, { do: 'copyChosen', ofMonster: true, say: "You can use 1 of its effects as this card's" }], once(0)),
    effect('During the End Phase: Target 1 "Stardust Dragon" in your Graveyard; return this card from the field to the Extra Deck, then Special Summon that target.', [
      move(SELF, 'deck'), summon(pick(GY, 'mine', { ...M, named: 'Stardust Dragon', exactName: true }, { target: true }))], { trigger: 'phase', phase: 'end', boardNeeds: [{ pile: GY, min: 1, filter: { ...M, named: 'Stardust Dragon', exactName: true } }] })]),
};
