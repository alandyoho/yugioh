// Answers from the hand or field to a target, a negation or damage, and monsters whose Set copies are mixed.
import { SELF, pick, target, all, move, summon, lp, detach, effect, spell, some, once } from './kit.js';

const CARD = { kind: 'card' };
const M = { kind: 'monster' };
const UP = { kind: 'monster', faceUp: true };
const GY = 'graveyard';
const FIELD = ['monsters', 'spelltraps'];
const FROM_HAND = { ...SELF, from: ['hand'] };
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const ANY = { timing: { turn: null } };
const cost = { cost: true };
const ATTACKER = { attacker: true, from: ['monsters'], side: 'theirs', filter: {}, n: 1, all: false, upTo: false };
const FOE = { battled: true, from: ['monsters'], side: 'theirs', filter: M, n: 1, all: false, upTo: false };
const FIGHTER = { battling: true, from: ['monsters'], side: 'mine', filter: M, n: 1, all: false, upTo: false };
const mixSets = { do: 'mixSets', say: 'Rearrange your face-down Defense Position monsters at random' };
const byName = (kind, theirs, say) => ({ do: 'turnLock', kind, about: 'declared', turns: [0, 1], ...(theirs ? { theirs: true } : {}), say });

export default {
  'Shifting Shadows': { effects: [
    spell('Once per turn: You can pay 300 Life Points; rearrange the face-down Defense Position monsters in your Main Monster Zones.', [
      lp('me', -300, cost), mixSets], { ...once(), ...MAIN, boardNeeds: [{ side: 'mine', min: 2, filter: { ...M, faceDown: true } }] })] },
  'Wandering Mummy': { effects: [
    effect('Once per turn, during your Main Phase: You can flip this card into face-down Defense Position, then rearrange the face-down Defense Position monsters in your Main Monster Zones.', [
      { do: 'position', pick: SELF, to: 'set' }, mixSets], { ...once(), ...MAIN })] },
  'Dragunity Pilum': some('When this card is Normal Summoned', [
    effect('When this card is Normal Summoned: You can Special Summon 1 Winged Beast-Type "Dragunity" monster from your hand, then equip it with this card.', [
      summon(pick('hand', 'mine', { ...M, race: 'Winged Beast', named: 'Dragunity' })),
      { do: 'equipSelf', pick: pick('monsters', 'mine', { ...M, named: 'Dragunity' }), sameTarget: true, ifDone: true, say: 'Equip this card to it' }], { trigger: 'summoned', how: 'normal' })]),
  'Psychic Tuning': some(['Select 1 Psychic-Type monster', 'It is treated as a Tuner', 'When this card is removed', 'When that monster is removed', 'When this card is sent'], [
    spell('Special Summon 1 Psychic-Type monster from your Graveyard in Attack Position. It is treated as a Tuner monster. When this card leaves the field, destroy that monster. When that monster leaves the field, destroy this card. When this card is sent to the Graveyard, take damage equal to that monster\'s Level x 400.', [
      summon(pick(GY, 'mine', { ...M, race: 'Psychic' }, { target: true }), 'attack', { bond: true, markOnSummon: { tunerNow: true } })])]),
  'Blackwing - Hillen the Tengu-wind': { effects: [
    effect("When you take 2000 or more Battle Damage from your opponent's monster's direct attack while this card is in your Graveyard: You can Special Summon 1 Level 3 or lower \"Blackwing\" monster and this card from your Graveyard. Their effects are negated.", [
      summon(pick(GY, 'mine', { ...M, named: 'Blackwing', levelMax: 3 }, { notSelf: true, target: true }), null, { negateSummoned: true }), summon({ ...SELF, from: [GY] }, null, { negateSummoned: true, ifDone: true })], {
      from: [GY], trigger: 'tookDamage', damage: 'battle', damageMin: 2000, damageDirect: true, limit: { hard: true, per: 'duel', index: 0 } })] },
  "Number 105: Battlin' Boxer Star Cestus": some("During either player's Battle Step", [
    effect("If a \"Battlin' Boxer\" monster you control battles an opponent's monster: You can detach 1 Xyz Material from this card; negate the effects of the opponent's monster until the end of the turn, your monster cannot be destroyed by that battle, and your opponent takes any battle damage you would have taken.", [
      detach(), { do: 'negate', pick: FOE, untilEndOfTurn: true }, { do: 'battleMod', mod: 'safeReflect', say: "Your monster isn't destroyed by this battle, and your opponent takes the battle damage you would have taken" }], { trigger: 'damageCalc', dcZones: ['monsters'], dcMatch: { named: "Battlin' Boxer" } })]),
  'Number C106: Giant Red Hand': some("Once per turn, during either player's turn", [
    effect("Once per turn, when a card or effect is activated on the field, if this card has a \"Number\" monster as an Xyz Material: Detach 1 Xyz Material from this card, and if you do, negate the effects of all other face-up cards on the field until the end of this turn.", [
      { do: 'detach', n: 1 }, { do: 'negate', pick: all(FIELD, 'either', { ...CARD, faceUp: true }, { notSelf: true }), untilEndOfTurn: true }], { ...once(), ...ANY, whenText: 'when a card or effect is activated on the field',
      materialNeeds: { filter: { named: 'Number' }, text: 'a "Number" monster as Xyz Material' } })]),
  'Vain Betrayer': some(["When an opponent's Xyz Monster declares", 'It cannot attack, also', "While that monster is on the field", 'When that monster leaves'], [
    spell("When an opponent's Xyz Monster declares an attack: Target the attacking monster; it cannot attack, also its effects are negated.", [
      { do: 'choose', pick: { ...ATTACKER, target: true } }, { do: 'negateAttack' }, { do: 'negate', pick: ATTACKER, tie: true, noAttack: true }], { whenText: "when an opponent's Xyz Monster declares an attack" }),
    effect("During each of your opponent's End Phases, while that monster is on the field: Send the top 3 cards of your opponent's Deck to the Graveyard.", [
      { do: 'millTheirs', n: 3 }], { from: ['spelltraps'], trigger: 'phase', phase: 'end', turn: 'theirs', noResponse: true })]),
  'Dramatic Rescue': { effects: [
    spell('When a card is activated that targets an "Amazoness" monster: Return that monster to the hand and Special Summon 1 other monster from your hand.', [
      move(pick('monsters', 'mine', { ...UP, named: 'Amazoness' }), 'hand'), summon(pick('hand', 'mine', M, { notLast: true }), null, { ifDone: true })], {
      whenText: 'when your opponent activates a card or effect that targets an "Amazoness" monster', boardNeeds: [{ side: 'mine', min: 1, filter: { ...UP, named: 'Amazoness' } }] })] },
  'Genex Ally Reliever': { effects: [
    effect("If you negate the activation of a Spell Card, Trap Card, or Effect Monster's effect activated by your opponent: You can Special Summon this card from your hand.", [
      summon(FROM_HAND)], { from: ['hand'], ...ANY, whenText: "if you negated the activation of your opponent's card or effect" })] },
  Inmato: { effects: [
    effect('When 1 other face-up Plant-Type monster is targeted by the effect of a Spell or Trap Card your opponent controls: You can Tribute this card; draw 2 cards.', [
      move(SELF, GY, { cost: true, tribute: true }), { do: 'draw', n: 2 }], { ...ANY, whenText: 'when your opponent activates a Spell or Trap Card that targets another Plant monster', boardNeeds: [{ side: 'mine', min: 1, other: true, filter: { ...UP, race: 'Plant' } }] })] },
  'Treasure Map': { effects: [
    spell('When an effect is activated that would return this card from the field to the hand: Draw 2 cards, then discard 1 card.', [
      { do: 'draw', n: 2 }, move(pick('hand', 'mine', CARD), GY, { discard: true })], { whenText: 'when an effect is activated that would return this card to the hand' })] },
  'Psi-Blocker': { effects: [
    effect("Once per turn: You can declare 1 card name; cards with that name, and their effects, cannot be used until the end of your opponent's next turn.", [
      { do: 'declareAny', say: 'Declare 1 card name' },
      byName('name', false, "You can't activate cards with that name until the end of your opponent's next turn"), byName('name', true, "Your opponent can't activate cards with that name until the end of their next turn"),
      byName('noSummonNamed', false, "You can't Summon monsters with that name until then"), byName('noSummonNamed', true, "Your opponent can't Summon monsters with that name until then")], { ...once(), ...MAIN })] },
  'Pain Painter': some('Once per turn: You can target up to 2', [
    effect('Once per turn: You can target up to 2 face-up Zombie-Type monsters you control, except this card; they become Level 2 until the End Phase. They cannot be used as Synchro Material, except for a Zombie-Type monster.', [
      { do: 'level', pick: target('mine', { race: 'Zombie', levelMin: 1 }, { n: 2, upTo: true, notSelf: true }), set: 2, untilEndPhase: true },
      { do: 'mark', pick: all('monsters', 'mine', M, { amongLast: true }), set: { onlySynchroFor: 'Zombie' }, ifDone: true, say: 'They can only be Synchro Material for a Zombie monster' }], { ...once(), ...MAIN })]),
};
