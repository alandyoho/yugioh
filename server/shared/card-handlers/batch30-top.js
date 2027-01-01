// The next thousand cards, fifth round.
import { SELF, pick, target, move, summon, destroy, lp, effect, spell, some, once, battled } from './kit.js';

const M = { kind: 'monster' };
const UP = { ...M, faceUp: true };
const inHand = { ...SELF, from: ['hand'] };
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const ATTACKER = { attacker: true, target: true, from: ['monsters'], side: 'theirs', filter: {}, n: 1, all: false, upTo: false };
const ATTACKED = { battled: true, target: true, from: ['monsters'], side: 'mine', filter: {}, n: 1, all: false, upTo: false };
const HOME = ['hand', 'monsters', 'graveyard'];
const halts = [move(SELF, 'graveyard', { cost: true }), { do: 'negateAttack' }, { do: 'endBattle' }];

export default {
  'Over Destiny': some('Target 1 "Destiny HERO" monster in your GY', [spell("Target 1 \"Destiny HERO\" monster in your GY; Special Summon 1 \"Destiny HERO\" monster from your Deck whose Level is less than or equal to half of that target's Level, but destroy it during the End Phase of this turn.", [
    { do: 'choose', pick: pick('graveyard', 'mine', { ...M, named: 'Destiny HERO' }, { target: true }) },
    summon(pick('deck', 'mine', { ...M, named: 'Destiny HERO' }, { levelHalfOfLast: true }), null, { endPhase: 'destroy' })])]),
  'Mind Trust': some('Tribute 1 Level 2 or higher monster', [spell("Tribute 1 Level 2 or higher monster; add 1 Tuner Monster from your Graveyard to your hand whose Level is less than or equal to half of the Tributed monster's.", [
    move(pick('monsters', 'mine', { ...M, levelMin: 2 }), 'graveyard', { cost: true, tribute: true }), move(pick('graveyard', 'mine', { ...M, frame: 'tuner' }, { levelHalfOfLast: true }), 'hand')])]),
  'Clay Charge': some('When an "Elemental HERO Clayman" you control', [spell('When an "Elemental HERO Clayman" you control is targeted for an attack: Destroy the attacking monster and that "Elemental HERO Clayman", and inflict 800 damage to your opponent.', [
    destroy(ATTACKER), destroy(ATTACKED), lp('opponent', -800)], { whenText: 'when an "Elemental HERO Clayman" you control is targeted for an attack' })]),
  'Hate Buster': some('When a Fiend-Type monster you control is targeted', [spell("When a Fiend-Type monster you control is targeted for an attack: Target the opponent's attacking monster and that monster you control; destroy both targets, and if you do, inflict damage to your opponent equal to the original ATK of the opponent's destroyed monster.", [
    destroy(ATTACKED), destroy(ATTACKER), lp('opponent', 0, { equalTo: 'atk', original: true, sign: -1, needsPick: true, ifDone: true })], { whenText: 'when a Fiend-Type monster you control is targeted for an attack' })]),
  'Absolute Crusader': some('If a Level 5 or higher monster is Special Summoned', [effect('If a Level 5 or higher monster is Special Summoned: Tribute this face-up card; destroy that Level 5 or higher monster.', [
    move(SELF, 'graveyard', { cost: true, tribute: true }), destroy(battled())], { trigger: 'otherSummoned', watched: { how: ['special'], filter: { ...M, levelMin: 5 } } })]),
  'Shiny Black "C"': some("During either player's turn, when exactly 1 Synchro", [effect("During either player's turn, when exactly 1 Synchro Monster is Special Summoned to your opponent's side of the field: You can banish this card from your Graveyard to target that face-up Synchro Monster; destroy that target.", [
    move({ ...SELF, from: ['graveyard'] }, 'banished', { cost: true }), destroy(battled())], { from: ['graveyard'], trigger: 'otherSummoned', watched: { side: 'theirs', how: ['special'], filter: { ...M, frame: 'synchro' } } })]),
  'Naturia Stinkbug': some('When a face-up "Naturia" monster you control is selected', [
    effect('When this card is selected as an attack target, you can send it to the Graveyard to negate that attack and end the Battle Phase.', halts, { trigger: 'attackTargeted' }),
    effect('When another face-up "Naturia" monster you control is selected as an attack target, you can send this face-up card you control to the Graveyard to negate that attack and end the Battle Phase.', halts, { trigger: 'attackDeclared', otherTargeted: { ...M, named: 'Naturia' } })]),
  'Beast Machine King Barbaros Ür': some('You can Special Summon this card', [effect('You can Special Summon this card (from your hand) by banishing 1 Machine-Type monster and 1 Beast-Warrior-Type monster from your hand, field, and/or Graveyard.', [
    move(pick(HOME, 'mine', { ...M, race: 'Machine' }), 'banished', { cost: true }), move(pick(HOME, 'mine', { ...M, race: 'Beast-Warrior', other: true }), 'banished', { cost: true }), summon(inHand)], { from: ['hand'], ...MAIN })]),
  'Sky Scourge Enrise': some('You can Special Summon this card', [effect('You can Special Summon this card (from your hand) by removing from play 3 LIGHT Fairy-Type monsters and 1 DARK Fiend monster in your Graveyard.', [
    move(pick('graveyard', 'mine', { ...M, attribute: 'LIGHT', race: 'Fairy' }, { n: 3 }), 'banished', { cost: true }), move(pick('graveyard', 'mine', { ...M, attribute: 'DARK', race: 'Fiend' }), 'banished', { cost: true }), summon(inHand)], { from: ['hand'], ...MAIN })]),
  'Vylon Ohm': some('If this card is Normal Summoned: Target 1 Equip Spell', [effect('If this card is Normal Summoned: Target 1 Equip Spell Card in your Graveyard; banish that target, and if you do, add it to your hand during your next Standby Phase.', [
    move(pick('graveyard', 'mine', { kind: 'spell', sub: 'Equip' }, { target: true }), 'banished'), { do: 'later', at: 'standby', whose: 'mine', nth: 1, kind: 'toHand' }], { trigger: 'summoned', how: 'normal' })]),
  'Alchemist of Black Spells': some('Once per turn, you can change this face-up Attack', [effect('Once per turn, you can change this face-up Attack Position card you control to face-up Defense Position and place 1 Spell Counter on a face-up card you control that you can place a Spell Counter on.', [
    { do: 'position', pick: SELF, to: 'defense' }, { do: 'counter', n: 1, pick: pick(['monsters', 'spelltraps'], 'mine', { kind: 'card', faceUp: true, holdsCounter: 'Spell' }) }], { ...once(), ...MAIN, turnNeeds: { selfAttack: true } })]),
  Butterflyoke: some("Once per turn, during either player's Main Phase", [spell("Once per turn, during either player's Main Phase or Battle Phase: You can change the equipped monster's Battle Position.", [
    { do: 'position', pick: { equipped: true, from: ['monsters'], side: 'either', filter: M, n: 1 }, to: 'other' }], { ...once(1), timing: { phases: ['main1', 'battle', 'main2'] } })]),
  'Exhausting Spell': some('Remove all Spell Counters on both sides', [spell('Remove all Spell Counters on both sides of the field.', [
    { do: 'clearCounters', pick: pick(['monsters', 'spelltraps'], 'either', { kind: 'card', faceUp: true, spellCounters: true }, { all: true }), say: 'Remove all Spell Counters on the field' }])]),
};
