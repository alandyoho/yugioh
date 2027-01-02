// Fire Fists from the graveyard, Tokens for beasts, and battles both monsters leave by.
import { SELF, pick, all, move, summon, stats, lp, detach, effect, spell, some, once, MANY, MOVED_N } from './kit.js';

const M = { kind: 'monster' };
const UP = { kind: 'monster', faceUp: true };
const GY = 'graveyard';
const FORMATION = { kind: 'spelltrap', named: 'Fire Formation' };
const mark = (p, set, say, more = {}) => ({ do: 'mark', pick: p, set, say, ...more });

export default {
  'Ultimate Fire Formation - Seito': some('Banish 7 "Fire Formation" Spell/Trap Cards from your Graveyard', [
    spell('Banish 7 "Fire Formation" Spell/Trap Cards from your Graveyard; Special Summon as many "Fire Fist" monsters as possible from your Graveyard, then you can Set "Fire Formation" Spell/Trap Cards from your Deck, up to the number Summoned.', [
      move(pick(GY, 'mine', FORMATION, { n: 7 }), 'banished', { cost: true }),
      summon(pick(GY, 'mine', { ...M, named: 'Fire Fist' }, { n: 1, fill: true })),
      { do: 'placeSpell', set: true, pick: pick('deck', 'mine', { ...FORMATION, notNames: ['Ultimate Fire Formation - Seito'] }, { n: MOVED_N, upTo: true }), say: 'Set "Fire Formation" Spells/Traps from your Deck, up to the number Summoned' }], {
      boardNeeds: [{ pile: GY, min: 7, filter: FORMATION }, { pile: GY, min: 1, filter: { ...M, named: 'Fire Fist' } }] })]),
  'Chronomaly Crystal Chrononaut': some('Once per turn, when this card is targeted for an attack', [
    effect("Once per turn, when this card is targeted for an attack: You can detach 1 Xyz Material from this card; this turn, this card cannot be destroyed by battle or by card effects, also your opponent takes any Battle Damage you would have taken from this battle.", [
      detach(), { do: 'protect', battle: true, effects: true, pick: SELF }, { do: 'battleMod', mod: 'reflect' }], { ...once(), trigger: 'attackTargeted' })]),
  'Scramble!! Scramble!!': some(["If your opponent's monsters on the field outnumber", 'Shuffle them into the Deck during the End Phase'], [
    spell('If your opponent\'s monsters outnumber your non-Token monsters: Tribute any number of "Mecha Phantom Beast Tokens"; Special Summon an equal number of "Mecha Phantom Beast" monsters from your Deck. Shuffle them into the Deck during the End Phase.', [
      move(pick('monsters', 'mine', { ...M, names: ['Mecha Phantom Beast Token'] }, { n: MANY, upTo: true }), GY, { cost: true, tribute: true }),
      summon(pick('deck', 'mine', { ...M, named: 'Mecha Phantom Beast' }, { n: MOVED_N }), null, { endPhase: 'deck' })], {
      boardNeeds: [{ more: true, notToken: true }, { side: 'mine', min: 1, filter: { ...M, names: ['Mecha Phantom Beast Token'] } }] })]),
  'Extra Veiler': some('When your opponent Special Summons a monster', [
    effect('When your opponent Special Summons a monster: You can Special Summon this card from your hand, and if you do, your opponent takes any effect damage you would have taken from their card effects this turn, instead.', [
      summon({ ...SELF, from: ['hand'] }), { do: 'turnLock', kind: 'veiler', ifDone: true, say: 'Your opponent takes any effect damage you would take from their card effects this turn' }], { from: ['hand'], whenText: 'when your opponent Special Summons a monster' })]),
  'Soul Drain Dragon': some("When Special Summoned, if your Life Points are lower than your opponent's", [
    effect("When Special Summoned, if your Life Points are lower than your opponent's: This card gains ATK equal to the difference, and if it does, your opponent takes no further damage this turn.", [
      stats('self', 0, 0, null, { lpDiff: true, say: "This card gains ATK equal to the difference between the players' LP" }),
      { do: 'turnLock', kind: 'noDamage', theirs: true, say: 'Your opponent takes no further damage this turn' }], { trigger: 'summoned', how: 'special', noResponse: true, boardNeeds: [{ lpLower: true }] })]),
  'Psychic Reactor': some(['If you control a Psychic-Type monster: Apply this effect', "When a Psychic-Type monster you control battles an opponent's monster"], [
    spell("If you control a Psychic-Type monster: This turn, when a Psychic-Type monster you currently control battles an opponent's monster, after damage calculation: Banish both monsters.", [
      mark(all('monsters', 'mine', { ...UP, race: 'Psychic' }), { reactorTurn: 'turn' }, "This turn, they and the opponent's monsters they battle are banished after damage calculation")], { boardNeeds: [{ side: 'mine', min: 1, filter: { ...UP, race: 'Psychic' } }] })]),
  'Crop Circles': some(['Send any number of monsters from your side of the field', 'If you fail to find a monster'], [
    spell('Send any number of monsters you control to the Graveyard; Special Summon from your Deck 1 "Alien" monster whose Level equals their total Levels.', [
      move(pick('monsters', 'mine', M, { n: MANY, upTo: true }), GY, { cost: true }),
      summon(pick('deck', 'mine', { ...M, named: 'Alien' }, { paid: true, levelSumOfLast: true })),
      lp('me', -2000, { unlessDone: true, say: 'If no monster was Special Summoned, you take 2000 damage' })], { boardNeeds: [{ side: 'mine', min: 1, filter: M }] })]),
};
