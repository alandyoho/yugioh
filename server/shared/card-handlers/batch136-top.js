// Cards the reader can't work out from their text (round 84).
import { effect, lp, move, pick, some, spell } from './kit.js';

const M = { kind: 'monster' }, GY = 'graveyard';

export default {
  'Ancient Lamp': some(['Before damage calculation, if this card is being attacked by an opponent\'s monster'], [
    effect("Before damage calculation, if this card is being attacked by an opponent's monster, and was face-down at the start of the Damage Step: You can target 1 monster your opponent controls, except the attacking monster; the attacking monster attacks it instead, and you proceed to damage calculation.", [
      { do: 'clash', pick: pick('monsters', 'theirs', M, { target: true }), say: 'The attacking monster attacks another monster your opponent controls instead' }],
    { trigger: 'damageStep', dsWhen: 'before', dsRole: 'target', dsFoe: {}, dsSelf: { faceDown: true }, boardNeeds: [{ side: 'theirs', min: 2, filter: M }] })]),
  'Spell Chronicle': some(['Activate this card by sending your entire hand', 'You can remove 2 Chronicle Counters'], [
    spell('Activate this card by sending your entire hand to the GY; banish 5 Spells/Traps from your Deck.', [
      move(pick('hand', 'mine', { kind: 'card' }, { all: true }), GY, { cost: true, say: 'Send your entire hand to the graveyard' }),
      move(pick('deck', 'mine', { kind: 'spelltrap' }, { n: 5 }), 'banished', { holds: true, say: 'Banish 5 Spells/Traps from your Deck' })]),
    spell("You can remove 2 Chronicle Counters from this card; your opponent chooses 1 card banished by this card's effect for you to add to your hand.", [
      { do: 'uncounter', n: 2, from: 'self', cost: true },
      { do: 'theirStep', step: move(pick('banished', 'theirs', { kind: 'card', bannedBySelf: true }), 'hand', { say: "Choose 1 card banished by Spell Chronicle: it goes to your opponent's hand" }), say: "Your opponent chooses 1 card banished by this card's effect, and it's added to your hand" }])]),
  'Xyz Xtreme !!': some(['When an Xyz Monster you control is destroyed by battle', 'The player who revealed the monster with lower ATK', "If the opponent doesn't reveal a monster"], [
    spell('When an Xyz Monster you control is destroyed by battle: Pay 1000 Life Points; you reveal 1 Xyz Monster from the Extra Deck with a Rank less than or equal to that destroyed monster\'s, and so can your opponent (simultaneously).', [
      lp('me', -1000, { cost: true }),
      { do: 'xyzDuel', pick: pick('extraDeck', 'mine', { ...M, frame: 'xyz' }, { rankMaxOfBattled: true }), say: 'You reveal an Xyz Monster from the Extra Deck, and so can your opponent: the lower ATK takes the difference as damage' }],
    { whenText: 'when an Xyz Monster you control is destroyed by battle' })]),
};
