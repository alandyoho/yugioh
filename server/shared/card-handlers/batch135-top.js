// Cards the reader can't work out from their text (round 83).
import { effect, move, pick, some, spell } from './kit.js';

const M = { kind: 'monster' }, GY = 'graveyard';
const ARCANA = { ...M, named: 'Arcana Force' };

export default {
  'Reverse Trap': some(['Until the End Phase, all effects that add or subtract', 'Additions now subtract', 'Multiplications and divisions'], [
    spell('Until the End Phase, all effects that add or subtract ATK or DEF are reversed.', [
      { do: 'turnLock', kind: 'reversed', say: 'Until the End Phase, what adds ATK or DEF subtracts it, and what subtracts it adds it' }])]),
  'The First Monarch': some(['If Summoned this way: You can discard 1 card', 'This card is also still a Trap'], [
    effect('If Summoned this way: You can discard 1 card, then declare 1 Attribute; this card becomes that Attribute, and can be treated as 2 Tributes for the Tribute Summon of a monster with the same Attribute as this card.', [
      move(pick('hand', 'mine', { kind: 'card' }), GY, { discard: true, say: 'Discard 1 card' }),
      { do: 'declare', what: 'attribute', any: true, say: 'Declare 1 Attribute' },
      { do: 'mark', self: true, set: { kindNow: { attribute: 'declared' }, monarch: true }, say: 'This card becomes that Attribute, and counts as 2 Tributes for a monster with it' }])]),
  'Arcana Force EX - The Dark Ruler': some(['When this card is Special Summoned: Toss a coin', 'Heads: This card can make a second attack'], [
    effect('When this card is Special Summoned: Toss a coin and gain the appropriate effect.', [
      { do: 'coin', times: 1, atLeast: 1, wrong: true },
      { do: 'mark', self: true, set: { arcana: 'heads' }, coinRight: true, say: 'Heads: this card can attack twice in each Battle Phase' },
      { do: 'mark', self: true, set: { arcana: 'tails' }, coinWrong: true, say: 'Tails: if this card is destroyed, all cards on the field are destroyed' }], { trigger: 'summoned', how: 'special' })]),
  'Arcana Call': some(['Select 1 "Arcana Force" monster you control', 'Remove from play 1 "Arcana Force" monster', 'Banish 1 "Arcana Force" monster', "Until the End Phase, the selected monster's effect"], [
    spell('Select 1 "Arcana Force" monster you control. Remove from play 1 "Arcana Force" monster from either player\'s Graveyard. Until the End Phase, the selected monster\'s effect becomes the removed monster\'s effect for the same coin toss result.', [
      { do: 'choose', pick: pick('monsters', 'mine', { ...ARCANA, faceUp: true }, { target: true }), say: 'Select 1 "Arcana Force" monster you control' },
      { do: 'copyCard', ontoLast: true, pick: pick(GY, 'either', ARCANA), say: 'It has the effect of an "Arcana Force" monster in a graveyard until the End Phase, for the same coin toss result' },
      move(pick(GY, 'either', M), 'banished', { sameTarget: true, say: 'Banish that monster' })],
    { boardNeeds: [{ side: 'mine', min: 1, filter: { ...ARCANA, faceUp: true } }] })]),
};
