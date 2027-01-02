// Cards nobody had started: Fusions from other piles, Graveyard Summons, and reactions to Equip Cards.
import { SELF, pick, target, all, battled, move, summon, destroy, stats, lp, effect, spell, once, hard, MANY } from './kit.js';

const M = { kind: 'monster' };
const UP = { kind: 'monster', faceUp: true };
const CARD = { kind: 'card' };
const GY = 'graveyard';
const cost = { cost: true };
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const choose = (p, more = {}) => ({ do: 'choose', pick: p, ...more });
const count = (from, side, filter, text) => ({ places: [{ zone: from, side }], filter, text });
const gem = { kind: 'monster', frame: 'fusion', named: 'Gem-Knight' };
const WET = { ...M, anyOf: [{ race: 'Fish' }, { race: 'Sea Serpent' }, { race: 'Aqua' }] };

export default {
  'Pyroxene Fusion': { effects: [spell('Send, from your hand or your side of the field to the Graveyard, the Fusion Material Monsters that are listed on a "Gem-Knight" Fusion Monster Card, then Special Summon that Fusion Monster from your Extra Deck.', [
    { do: 'fusion', filter: gem, materials: { from: ['hand', 'monsters'], side: 'mine' } }])] },
  'Fragment Fusion': { effects: [spell('Banish from your Graveyard the Fusion Material Monsters that are listed on a "Gem-Knight" Fusion Monster Card, then Special Summon that Fusion Monster from your Extra Deck. Destroy it during the End Phase.', [
    { do: 'fusion', filter: gem, materials: { from: [GY], side: 'mine', to: 'banished' }, endPhase: 'destroy' }])] },
  'Secret Sect Druid Dru': { effects: [effect('When this card is Normal Summoned: You can target 1 Level 4 DARK monster in your Graveyard with 0 ATK and/or DEF, except "Secret Sect Druid Dru"; Special Summon that target in face-up Defense Position. Its effects are negated.', [
    summon(pick(GY, 'mine', { ...M, attribute: 'DARK', level: 4, except: 'Secret Sect Druid Dru', anyOf: [{ atkMax: 0 }, { defMax: 0 }] }, { target: true }), 'defense', { negateSummoned: true })], { trigger: 'summoned', how: 'normal', ...hard() })] },
  'Fish Rain': { effects: ['Fish', 'Sea Serpent', 'Aqua'].map((race) => spell('When a face-up Fish, Sea Serpent, or Aqua-Type monster on the field is banished: Special Summon 1 Level 3 or lower Fish, Sea Serpent, or Aqua-Type monster from your hand.', [
    summon(pick('hand', 'mine', { ...WET, levelMin: 1, levelMax: 3 }))], { choice: 'rain', whenText: `when a face-up ${race}-Type monster on the field is banished` })) },
  'Variety Comes Out': { effects: [spell('Return 1 face-up Synchro Monster you control to the Extra Deck to select and Special Summon a Tuner monster(s) from your Graveyard, whose total Levels equal the Level of that Synchro Monster. You cannot Synchro Summon the turn you activate this card.', [
    move(pick('monsters', 'mine', { ...UP, frame: 'synchro' }), 'deck', { cost: true, say: 'Return 1 face-up Synchro Monster you control to the Extra Deck' }), summon(pick(GY, 'mine', { ...M, sub: 'Tuner' }, { n: MANY, upTo: true, totalLevel: { of: 'last', times: 1 } }))])] },
  'Xyz Revenge': { effects: [spell('If your opponent controls a face-up Xyz Monster that has Xyz Material: Target 1 Xyz monster in your Graveyard; Special Summon it, then detach 1 Xyz Material from a monster your opponent controls and attach it to that monster.', [
    summon(pick(GY, 'mine', { ...M, frame: 'xyz' }, { target: true })), { do: 'stealMaterial', pick: pick('monsters', 'theirs', { ...UP, hasMaterial: true }), ifDone: true }], { ...hard(), boardNeeds: [{ side: 'theirs', min: 1, filter: { ...UP, hasMaterial: true } }] })] },
  'Synchro Soldier': { effects: [effect('Once per turn, during your Main Phase 1, you can select 1 face-up Synchro Monster you control. Remove it from play and inflict 600 damage to your opponent. During your next Standby Phase it returns to the field.', [
    move(target('mine', { frame: 'synchro' }), 'banished', { comesBack: { when: 'standby' } }), lp('opponent', -600, { ifDone: true })], { ...once(), timing: { turn: 'mine', phases: ['main1'] } })] },
  'Geo Genex': { effects: [effect('Once per turn, if you control a face-up Level 4 or lower "Genex" monster(s), you can switch the original ATK and DEF of this card until the End Phase.', [
    stats('self', 0, 0, 'turn', { set: { atk: 'swapOriginal', def: 'swapOriginal' }, say: "Switch this card's original ATK and DEF" }), { do: 'mark', pick: SELF, set: { geoSwap: true }, say: 'It switches back when you control no face-up Level 4 or lower "Genex" monster' }], { ...once(), ...MAIN, boardNeeds: [{ side: 'mine', min: 1, filter: { ...UP, named: 'Genex', levelMin: 1, levelMax: 4 } }] })] },
  // Two effects to choose from: the opponent's hand and Deck aren't allowed, only their Graveyard.
  'Cocoon Veil': { effects: [['mine', ['hand', 'deck', GY], 'your hand, Deck or Graveyard'], ['theirs', [GY], "your opponent's Graveyard"]].map(([side, from, words]) => spell(`Activate by Tributing 1 face-up "Chrysalis" monster. This turn, any damage to a player caused by an effect becomes 0. Special Summon 1 "Neo-Spacian" monster written on the "Chrysalis" monster you Tributed from ${words}.`, [
    move(pick('monsters', 'mine', { ...UP, named: 'Chrysalis' }), GY, { cost: true, tribute: true }),
    summon(pick(from, side, { ...M, named: 'Neo-Spacian' }, { listedByLast: true, listedAny: true }), null, { say: `Special Summon the "Neo-Spacian" monster named on it from ${words}` }),
    { do: 'turnLock', kind: 'noEffectDamage', say: 'You take no effect damage this turn' }, { do: 'turnLock', kind: 'noEffectDamage', theirs: true, say: 'Your opponent takes no effect damage this turn' }], { choice: 'veil' })) },
  'Heartfelt Appeal': { effects: [spell("When you take battle damage from your opponent's direct attack: Take control of the 1 face-up monster your opponent controls with the highest DEF, until your next End Phase. Its effects are negated, also it cannot declare an attack.", [
    move(pick('monsters', 'theirs', { ...UP, extreme: { way: 'highest', stat: 'def' } }), 'field', { control: true, untilMyEnd: true, noAttack: true, say: 'Take control of the face-up monster with the highest DEF until your next End Phase' }),
    { do: 'negate', pick: pick('monsters', 'mine', UP), sameTarget: true, ifDone: true }], { whenText: "when you take battle damage from your opponent's direct attack" })] },
  'Five Brothers Explosion': { effects: [
    spell('When this card is activated: Gain 500 LP for each Continuous Spell/Trap Card you control.', [lp('me', 500, { per: count('spelltraps', 'mine', { kind: 'spelltrap', sub: 'Continuous', faceUp: true }, 'Continuous Spell/Trap you control') })]),
    effect("If this face-up card you control is sent to your Graveyard by your opponent's card effect: Inflict 500 damage to your opponent for each Continuous Spell/Trap Card in your Graveyard.", [
      lp('opponent', -500, { per: count(GY, 'mine', { kind: 'spelltrap', sub: 'Continuous' }, 'Continuous Spell/Trap in your Graveyard') })], { from: [GY], trigger: 'graveyard', fromField: true, byOpponent: true, noResponse: true })] },
  'Shadow Impulse': { effects: [spell('When a Synchro Monster(s) you control is destroyed by battle or by card effect and sent to the Graveyard: Target 1 of those Synchro Monsters; Special Summon from your Extra Deck, 1 Synchro Monster with the same Level and Type as that monster, but with a different name.', [
    choose({ ...battled({ ...M, frame: 'synchro' }), from: [GY] }), summon(pick('extraDeck', 'mine', { ...M, frame: 'synchro' }, { sameLevelAsLast: true, raceOfLast: true, notNameOfLast: true }))], { ...hard(), whenText: 'when a Synchro monster you control is destroyed and sent to your Graveyard' })] },
  "Umbral Horror Will o' the Wisp": { effects: [
    effect('When this card is Normal or Special Summoned: You can target 1 "Umbral Horror" monster you control or in your Graveyard, except this card; this card\'s Level becomes the current Level of that monster.', [
      choose(pick(['monsters', GY], 'mine', { ...M, named: 'Umbral Horror' }, { notSelf: true, target: true })), { do: 'level', pick: SELF, levelOfLast: true }], { trigger: 'summoned', how: 'any' }),
    effect('When this Attack Position card is destroyed by battle and sent to the Graveyard: Destroy the monster that destroyed this card.', [
      destroy(battled(), { say: 'Destroy the monster that destroyed this card' })], { from: [GY], noResponse: true, whenText: 'when this card is destroyed by battle and sent to the Graveyard' })] },
  'The Grave of Enkindling': { effects: [spell('You can only activate this card when a monster on your side of the field is destroyed as a result of battle and sent to the Graveyard. You and your opponent each select 1 monster from your respective Graveyards and Special Summon them in Defense Position.', (() => {
    const s = summon(pick(GY, 'mine', M), 'defense'); return [s, { do: 'theirStep', step: s }]; })(), { whenText: 'when a monster you control is destroyed by battle and sent to your Graveyard' })] },
  'Spellbook Library of the Heliosphere': { effects: [spell('If you have 5 or more "Spellbook" Spell Cards in your Graveyard: Excavate the top 2 cards of your Deck, add any excavated "Spellbook" Spell Cards to your hand, also shuffle the other cards into the Deck.', [
    { do: 'excavateTop', n: 2, filter: { kind: 'spell', named: 'Spellbook' }, takeAll: true, to: 'hand', rest: 'bottom', say: 'Excavate the top 2 cards of your Deck: "Spellbook" Spells go to your hand' }, { do: 'shuffleDeck', say: 'Shuffle your Deck' }], { ...hard(), boardNeeds: [{ pile: GY, min: 5, filter: { kind: 'spell', named: 'Spellbook' } }] })] },
  'Super Defense Robot Lio': { effects: [
    effect('When this card is Normal Summoned: You can Special Summon 1 "Super Defense Robot" monster or "Orbital 7" from your hand.', [summon(pick('hand', 'mine', { ...M, anyOf: [{ named: 'Super Defense Robot' }, { names: ['Orbital 7'] }] }))], { trigger: 'summoned', how: 'normal' }),
    ...['Super Defense Robot', 'Orbital 7'].map((name) => effect('Once per turn, when exactly 1 "Super Defense Robot" monster or "Orbital 7" is added from your Graveyard to your hand: You can Special Summon it from your hand.', [
      summon(pick('hand', 'mine', { ...M, gained: true }))], { ...once(1), choice: 'lio', whenText: `when a "${name}" monster is added from your Graveyard to your hand` }))] },
  'Red Dragon Ninja': { effects: ['top', 'bottom'].map((where) => effect(`When this card is Summoned: You can banish 1 "Ninja" or "Ninjitsu Art" card from your GY, then target 1 Set card your opponent controls; reveal that Set card, then return it to the ${where} of the Deck.`, [
    move(pick(GY, 'mine', { ...CARD, anyOf: [{ named: 'Ninja' }, { named: 'Ninjitsu Art' }], notNames: [] }), 'banished', cost), move(pick(['monsters', 'spelltraps'], 'theirs', { ...CARD, faceDown: true }, { target: true }), 'deck', { [where]: true })], { trigger: 'summoned', how: 'any', choice: 'ninja', ...hard() })) },
  'Noble Knight Gwalchavad': { effects: [effect('While equipped with a "Noble Arms" Equip Spell Card: You can target 1 "Noble Knight" monster in your Graveyard; add it to your hand, and if you do, destroy 1 "Noble Arms" Equip Spell Card you control.', [
    move(pick(GY, 'mine', { ...M, named: 'Noble Knight' }, { target: true }), 'hand'), destroy(pick('spelltraps', 'mine', { kind: 'spell', sub: 'Equip', named: 'Noble Arms', faceUp: true }), { ifDone: true })], { ...hard(), ...MAIN, boardNeeds: [{ side: 'mine', min: 1, filter: { kind: 'spell', sub: 'Equip', named: 'Noble Arms', faceUp: true, equippedToSelf: true } }] })] },
  'Mischief of the Yokai': { effects: [
    spell('Each face-up monster on the field loses 2 Levels, until the End Phase.', [{ do: 'level', pick: all('monsters', 'either', { ...UP, levelMin: 1 }), by: -2, untilEndPhase: true }]),
    effect('You can remove from play this card from your Graveyard to select 1 face-up monster, and reduce its Level by 1, until the End Phase. This effect cannot be activated the turn this card is sent to the Graveyard.', [
      move({ ...SELF, from: [GY] }, 'banished', cost), { do: 'level', pick: target('either', { levelMin: 1 }), by: -1, untilEndPhase: true }], { from: [GY] })] },
};
