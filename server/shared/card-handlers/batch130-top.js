// Cards the reader can't work out from their text (round 77).
import { effect, move, pick, some, spell, summon } from './kit.js';

const M = { kind: 'monster' }, GY = 'graveyard', CARD = { kind: 'card' }, cost = { cost: true };
const WARRIOR = 'when a Level 4 or lower Warrior monster is Normal Summoned to your side of the field';
const GUARD = { do: 'mark', pick: pick(['monsters', 'spelltraps'], 'mine', CARD, { target: true, notSelf: true }), set: { prisonerTurn: 'turn' }, say: 'Target 1 card you control: monster effects that target it this turn are negated' };

export default {
  'Copy Knight': some('When a Level 4 or lower Warrior', [
    spell('When a Level 4 or lower Warrior-Type monster is Normal Summoned to your side of the field: Special Summon this card as a Normal Monster with the same name and Level as the Normal Summoned monster.', [
      { do: 'trapMonster', normal: true, defense: false, likeSummoned: true, stats: { race: 'Warrior', attribute: 'LIGHT', level: 4, atk: 0, def: 0 }, say: 'Special Summon this card as a Normal Monster with the same name and Level as the Summoned monster' }], { whenText: WARRIOR })]),
  'Forced Requisition': some(['You can activate this card when you discard', 'After that, each time you discard'], [
    spell('You can activate this card when you discard from your hand.', [
      { do: 'mark', self: true, set: { requisition: true }, say: 'From now on, your opponent discards as many cards as you do' }], { whenText: 'if you discard from your hand', whileSet: true }),
    spell('Each time you discard from your hand, your opponent must also discard the same number of cards.', [
      { do: 'theirStep', step: move(pick('hand', 'mine', CARD, { nDiscarded: true }), GY, { discard: true, say: 'Discard as many cards as your opponent did' }), say: 'Your opponent discards as many cards as you did' }],
    { whenText: 'if you discard from your hand', whileUp: true, noResponse: true })]),
  'Desperate Tag': some('If a face-up Attack Position monster you control is destroyed by battle', [
    spell('If a face-up Attack Position monster you control is destroyed by battle, during damage calculation, you can reduce the Battle Damage from this battle to 0 and Special Summon 1 Level 4 or lower Warrior-Type monster from your hand at the end of the Damage Step.', [
      { do: 'battleMod', mod: 'noDamage', summons: true, say: 'You take no battle damage from this battle, then you Special Summon 1 Level 4 or lower Warrior monster from your hand' }],
    { trigger: 'damageCalc', dcZones: ['spelltraps'], dcWouldDie: true, dcInAttack: true })]),
  'Skill Prisoner': some(['Target 1 card you control; this turn', "During either player's turn, except the turn this card was sent"], [
    spell('Target 1 card you control; this turn, when any monster effect resolves that targeted that card at activation, negate that effect.', [GUARD]),
    effect("During either player's turn, except the turn this card was sent to the Graveyard: You can banish this card from your Graveyard, then target 1 card you control; this turn, when any monster effect resolves that targeted that card at activation, negate that effect.", [
      move({ self: true, from: [GY], side: 'mine', filter: {}, n: 1, all: false }, 'banished', cost), GUARD], { from: [GY], ownNeeds: { notSentNow: true } })]),
};
