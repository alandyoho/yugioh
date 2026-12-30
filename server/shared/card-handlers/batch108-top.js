// Round 55: effects that come back to something from earlier: a Tributed monster's Rank, damage taken
// this turn, the monsters used for a Tribute Summon, or a monster beaten in battle.
import { SELF, battled, pick, target, move, summon, spell, effect, some } from './kit.js';

const GY = 'graveyard', M = { kind: 'monster' }, UP = { kind: 'monster', faceUp: true };
const mark = (p, set, say, more = {}) => ({ do: 'mark', ...(p === 'self' ? { self: true } : { pick: p }), set, say, ...more });
const atEnd = (key) => ({ from: [GY], trigger: 'phase', phase: 'end', turn: 'both', noResponse: true, ownNeeds: { markNow: key } });

export default {
  'Purge Ray': some(['Tribute 1 Xyz Monster; during the End Phase'], [
    spell('Tribute 1 Xyz Monster; during the End Phase, Special Summon 1 "Number" monster from your Extra Deck.', [
      move(pick('monsters', 'mine', { ...UP, frame: 'xyz' }), GY, { cost: true, tribute: true }),
      mark('self', { purgeTurn: 'turn', purgeRank: 'levelOfLast', purgeRace: 'raceOfLast' }, 'The "Number" monster is Special Summoned during the End Phase')]),
    effect('During the End Phase: Special Summon from your Extra Deck 1 "Number" monster with the same Type, but 1 Rank lower, as the Tributed monster.', [
      summon(pick('extraDeck', 'mine', { ...M, frame: 'xyz', named: 'Number' }, { purged: true }), null, { say: 'Special Summon 1 "Number" monster with the same Type as the Tributed monster, but 1 Rank lower' })], atEnd('purgeTurn'))]),
  'Damage Translation': some(['Halve all effect damage you take this turn', 'During the End Phase this turn, Special Summon 1 "Ghost Token"'], [
    spell('Halve all effect damage you take this turn.', [
      { do: 'lockSelf', kind: 'halfEffectMine', say: 'Any effect damage you take this turn is halved' }, mark('self', { ghostTurn: 'turn', ghosts: 0 }, 'You get 1 "Ghost Token" during the End Phase for each time you take effect damage this turn')]),
    effect('During the End Phase: Special Summon 1 "Ghost Token" (Fiend-Type/DARK/Level 1/ATK 0/DEF 0) in Defense Position for each time you took effect damage this turn.', [
      { do: 'token', n: 1, nMark: 'ghosts', side: 'mine', token: { name: 'Ghost Token', race: 'Fiend', attribute: 'DARK', level: 1, atk: 0, def: 0 }, position: 'defense', say: 'Special Summon 1 "Ghost Token" for each time you took effect damage this turn' }], { ...atEnd('ghostTurn'), ownNeeds: { markNow: 'ghostTurn', marked: 'ghosts' } })]),
  'Big Evolution Pill': some(['Tribute 1 Dinosaur-Type monster to activate this card'], [
    spell('Tribute 1 Dinosaur-Type monster to activate this card.', [move(pick('monsters', 'mine', { ...M, race: 'Dinosaur' }), GY, { cost: true, tribute: true })])]),
  Gamushara: some(['When a Defense Position monster you control is targeted for an attack', 'Then, if the attacking monster is destroyed'], [
    spell('When a Defense Position monster you control is targeted for an attack: Change that monster to face-up Attack Position.', [
      { do: 'position', pick: battled(), to: 'attack', say: 'Change the attacked monster to face-up Attack Position' },
      mark('self', { gamuTurn: 'turn' }, "If the attacking monster is destroyed by that battle, your opponent takes damage equal to its original ATK")], { whenText: 'when a Defense Position monster you control is targeted for an attack' })]),
  'Mosaic Manticore': some(['During the Standby Phase of your next turn after you Tribute Summoned', 'They cannot declare an attack'], [
    effect('During the Standby Phase of your next turn after you Tribute Summoned this face-up card: Special Summon from the Graveyard as many monsters as possible that were used for its Tribute Summon. They cannot declare an attack, and their effects are negated.', [
      summon(pick(GY, 'either', M, { usedForSelf: true, all: true }), null, { negateSummoned: true, noAttack: true, say: 'Special Summon as many monsters used for its Tribute Summon as possible; they can\'t attack and their effects are negated' })], { trigger: 'phase', phase: 'standby', turn: 'mine', noResponse: true, ownNeeds: { tributedLastTurn: true } })]),
  'Alien Mother': some(['If this card destroys a monster with an A-Counter by battle', "When this card is removed from the field, all monsters"], [
    effect('At the end of the Battle Phase: Special Summon the monsters with an A-Counter that this card destroyed by battle this turn to your side of the field.', [
      summon(pick(GY, 'either', { ...M, mothered: true, leftNow: true }, { all: true }), null, { tiedTo: 'destroy', say: 'Special Summon the monsters with an A-Counter that this card destroyed by battle this turn' })], { trigger: 'phase', phase: 'battleEnd', turn: 'both', noResponse: true, ownNeeds: { markNow: 'motherTurn' } })]),
  "Spiders' Lair": some(['Once per turn, you can select 1 face-up Insect', 'While this card remains on the field, any opponent'], [
    spell('Once per turn, you can select 1 face-up Insect-Type monster you control.', [
      mark(target('mine', { ...UP, race: 'Insect' }), { lair: true }, 'Choose 1 face-up Insect monster you control: opposing monsters that battle it end up in Defense Position')], { limit: { per: 'turn', index: 0 }, whileUp: true, timing: { turn: 'mine', phases: ['main1', 'main2'] } })]),
  'Total Defense Shogun': some(['This card is changed to Defense Position when it is Normal Summoned'], [
    effect('When this card is Normal Summoned or Flip Summoned: Change it to Defense Position.', [{ do: 'position', pick: SELF, to: 'defense' }], { trigger: 'summoned', how: 'normalOrFlip', noResponse: true })]),
};
