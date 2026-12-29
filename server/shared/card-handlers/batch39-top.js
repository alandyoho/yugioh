// More of the next 1,000 most-viewed cards that the existing steps can carry out.
import { SELF, pick, move, summon, lp, detach, effect, spell, some, hard } from './kit.js';

const M = { kind: 'monster' };
const UP = { ...M, faceUp: true };
const CARD = { kind: 'card' };
const GY = 'graveyard';
const FIELD = ['monsters', 'spelltraps'];
const inGrave = { ...SELF, from: [GY] };
const FIST = { ...CARD, faceUp: true, anyOf: [{ named: 'Fire Fist' }, { named: 'Fire Formation' }] };

export default {
  'Heraldic Beast Aberconway': some('If this card is in the Graveyard', [effect('If this card is in the Graveyard: You can banish another "Heraldic Beast Aberconway" from your Graveyard to target 1 "Heraldic Beast" monster in your Graveyard; add that target to your hand.', [
    move(pick(GY, 'mine', { names: ['Heraldic Beast Aberconway'] }, { notSelf: true }), 'banished', { cost: true }), move(pick(GY, 'mine', { ...M, named: 'Heraldic Beast' }, { target: true }), 'hand')], { ...hard(), from: [GY] })]),
  'Goe Goe the Gallant Ninja': some(['When this card inflicts Battle Damage', 'Your opponent must have at least 5 cards'], [effect('When this card inflicts Battle Damage to your opponent: Your opponent must discard 2 random cards. They must have at least 5 cards in their hand.', [
    move(pick('hand', 'theirs', CARD, { n: 2, random: true }), GY, { discard: true })], { trigger: 'battleDamage', handNeeds: { theirs: 5 } })]),
  'Wind-Up Rat': some(['During your Main Phase: You can target 1 "Wind-Up"', 'This effect can only be used once'], [effect('During your Main Phase: You can target 1 "Wind-Up" monster in your Graveyard; change this face-up Attack Position card you control to face-up Defense Position, and Special Summon that target in face-up Defense Position. This effect can only be used once while this card is face-up on the field.', [
    { do: 'position', pick: SELF, to: 'defense' }, summon(pick(GY, 'mine', { ...M, named: 'Wind-Up' }, { target: true }), 'defense')], { ownNeeds: { faceUpAttack: true }, whileUp: true })]),
  'Valkyrian Knight': some('When this card is destroyed by battle', [effect('When this card is destroyed by battle and sent to the Graveyard: You can banish 1 Warrior-Type monster and this card from your Graveyard, then target 1 Level 5 or higher Warrior-Type monster in your Graveyard; Special Summon that target.', [
    move(pick(GY, 'mine', { ...M, race: 'Warrior' }, { notSelf: true }), 'banished', { cost: true }), move(inGrave, 'banished', { cost: true }), summon(pick(GY, 'mine', { ...M, race: 'Warrior', levelMin: 5 }, { target: true }))],
  { from: [GY], trigger: 'graveyard', fromField: true, cause: 'battle' })]),
  'Brotherhood of the Fire Fist - Cardinal': some('You can detach 2 materials', [effect('You can detach 2 materials from this card, then target 2 "Fire Fist" / "Fire Formation" cards in your GY and/or face-up field, and 2 cards in your opponent\'s GY and/or face-up field; shuffle those targets into the Deck.', [
    detach(2), move(pick([GY, ...FIELD], 'mine', FIST, { n: 2, target: true }), 'deck'), move(pick([GY, ...FIELD], 'theirs', { ...CARD, faceUp: true }, { n: 2, target: true }), 'deck')], hard())]),
  'Wall of Ivy': some(['FLIP: Special Summon 1 "Ivy Token"', 'When this Token is destroyed'], [effect("FLIP: Special Summon 1 \"Ivy Token\" in Defense Position to your opponent's side of the field. When this Token is destroyed, its controller takes 300 damage.", [
    { do: 'token', n: 1, side: 'theirs', token: { name: 'Ivy Token', race: 'Plant', attribute: 'EARTH', level: 1, atk: 0, def: 0 }, position: 'defense', destroyDamage: 300 }], { trigger: 'flip' })]),
  Gagagawind: { effects: [spell('Special Summon 1 "Gagaga" monster from your hand as a Level 4 monster.', [summon(pick('hand', 'mine', { ...M, named: 'Gagaga' }), null, { markOnSummon: { levelNow: 4 } })])] },
  'Photon Veil': { effects: [spell('Shuffle 3 LIGHT monsters from your hand into the Deck, then add 1 to 3 Level 4 or lower LIGHT monsters from your Deck to your hand. If you add 2 or more monsters, they must have the same name.', [
    move(pick('hand', 'mine', { ...M, attribute: 'LIGHT' }, { n: 3 }), 'deck'), move(pick('deck', 'mine', { ...M, attribute: 'LIGHT', levelMax: 4 }, { n: 3, upTo: true, sameName: true }), 'hand', { ifDone: true })])] },
  'Soul of Fire': { effects: [spell('Your opponent draws 1 card. Select 1 Pyro-Type monster from your Deck and remove it from play. Inflict damage to your opponent equal to half the ATK of the removed monster. If you activate this card, you cannot declare an attack this turn.', [
    { do: 'drawTheirs', n: 1 }, move(pick('deck', 'mine', { ...M, race: 'Pyro' }), 'banished'), lp('opponent', 0, { equalTo: 'atk', original: true, half: true, sign: -1, needsPick: true }), { do: 'turnLock', kind: 'noAttack', say: "You can't declare an attack this turn" }])] },
  'Lightwave Tuning': { effects: [spell('Select 1 Level 4 LIGHT monster you control. It is treated as a Tuner monster while it is face-up on the field.', [
    { do: 'mark', pick: pick('monsters', 'mine', { ...UP, attribute: 'LIGHT', level: 4 }), set: { tunerNow: true }, say: 'It is treated as a Tuner monster while face-up' }])] },
  'Destiny HERO - Departed': some('During your Standby Phase, if this card is in your Graveyard', [effect("During your Standby Phase, if this card is in your Graveyard: Special Summon it in face-up Attack Position to your opponent's side of the field.", [
    summon(inGrave, 'attack', { toTheirs: true })], { from: [GY], trigger: 'phase', phase: 'standby', turn: 'mine' })]),
};
