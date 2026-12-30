// Cards guarded by the ones they chose, a Summon with a price at the Battle Phase, and coin results turned over.
import { SELF, pick, target, move, summon, effect, spell, some, once, hard } from './kit.js';

const M = { kind: 'monster' };
const CARD = { kind: 'card' };
const GY = 'graveyard';
const cost = { cost: true };
const mark = (set, say, more) => ({ do: 'mark', set, say, ...more });

export default {
  'Viser Des': some(['If this card is Normal Summoned: Target 1 monster', 'This card cannot be destroyed by battle while the targeted'], [
    effect("If this card is Normal Summoned: Target 1 monster your opponent controls; during your third Standby Phase after this effect's activation, destroy that monster. This card cannot be destroyed by battle while the targeted monster is on the field.", [
      mark({ wards: 'self' }, "Target 1 monster: this card can't be destroyed by battle while it's on the field", { pick: target('theirs', M) }),
      { do: 'later', at: 'standby', whose: 'mine', nth: 3, kind: 'destroy', say: 'It is destroyed during your 3rd Standby Phase' }], { trigger: 'summoned', how: 'normal' })]),
  'Divine Grace - Northwemko': some(['This card can only be Ritual Summoned with', 'When this card is Ritual Summoned: Select a number', 'While any of the selected cards are face-up'], [
    effect("When this card is Ritual Summoned, select face-up cards on the field, up to the number of monsters used for the Ritual Summon. While any of them are face-up on the field, this card cannot be destroyed by card effects.", [
      mark({ wards: 'self' }, "Select face-up cards, up to the number of monsters you used: card effects can't destroy this card while any of them is face-up", { pick: pick(['monsters', 'spelltraps'], 'either', { ...CARD, faceUp: true }, { ritualUsed: true, upTo: true, notSelf: true }) })], { trigger: 'summoned', how: 'ritual' })]),
  'Fishborg Archer': some(['If this card is in your Graveyard and you control no monsters', 'But destroy all monsters you control'], [
    effect("If this card is in your Graveyard and you control no monsters: You can discard 1 WATER monster; Special Summon this card, but destroy all monsters you control at the beginning of this turn's Battle Phase, except for WATER monsters.", [
      move(pick('hand', 'mine', { ...M, attribute: 'WATER' }), GY, { cost: true, discard: true }), summon({ ...SELF, from: [GY] }),
      { do: 'later', at: 'battle', thisTurn: true, kind: 'destroy', allBut: 'WATER', say: 'Your non-WATER monsters are destroyed when the Battle Phase starts this turn' }], {
      from: [GY], ...hard(0), timing: { turn: 'mine', phases: ['main1', 'main2'] }, boardNeeds: [{ side: 'mine', none: true, filter: M }] })]),
  Trifortressops: some(["During either player's turn, if your opponent Summoned 3", 'If Summoned this way, it is unaffected'], [
    effect("During either player's turn, if your opponent Summoned 3 or more monsters this turn: You can Special Summon this card from your hand. If Summoned this way, it is unaffected by other cards' effects, but loses 500 DEF during each player's Standby Phase.", [
      summon({ ...SELF, from: ['hand'] }), { do: 'unaffected', pick: SELF, kinds: ['spell', 'trap', 'monster'], stays: true, say: "It is unaffected by other cards' effects" },
      mark({ fadesDef: true }, 'It loses 500 DEF during each Standby Phase', { self: true })], { from: ['hand'], timing: { turn: null }, turnNeeds: { theirSummons: 3 } })]),
  'Reversal of Fate': { effects: [spell('Select 1 "Arcana Force" monster you control. That monster\'s effect is now treated as the opposite coin toss result.', [
    mark({ arcana: 'flip' }, 'Select 1 "Arcana Force" monster you control: its coin toss result becomes the opposite', { pick: target('mine', { named: 'Arcana Force', markedAs: 'arcana' }) })])] },
  'Dust Storm of Gusto': { effects: [spell('Your opponent cannot activate cards or effects when "Gusto" monsters you control declare their attacks this turn.', [
    { do: 'lockSelf', kind: 'quietGusto', say: 'Your opponent can\'t respond to the attacks of your "Gusto" monsters this turn' }], { timing: { turn: 'mine' } })] },
  'The Agent of Wisdom - Mercury': some(['During your Standby Phase', 'Only if you controlled this face-up card'], [
    effect("During your Standby Phase, if you controlled this face-up card and had no cards in your hand at the end of the opponent's last End Phase: Draw 1 card.", [{ do: 'draw', n: 1 }], { trigger: 'phase', phase: 'standby', turn: 'mine', marked: 'emptyHandTurn' })]),
  'Bujin Mikazuchi': some(['Once per turn, during the End Phase', 'Only if a "Bujin" monster was sent'], [
    effect('Once per turn, during the End Phase, if a "Bujin" monster(s) was sent from your hand to your Graveyard this turn while you controlled this face-up card: You can add 1 "Bujin" Spell/Trap Card from your Deck to your hand.', [
      move(pick('deck', 'mine', { kind: 'spelltrap', named: 'Bujin' }), 'hand')], { trigger: 'phase', phase: 'end', turn: 'both', marked: 'bujinTurn', ...once(1) })]),
};
