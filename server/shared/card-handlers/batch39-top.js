// More of the next 1,000 most-viewed cards that the existing steps can carry out.
import { SELF, pick, all, battled, move, summon, stats, lp, detach, effect, spell, once, some, hard } from './kit.js';

const M = { kind: 'monster' };
const UP = { ...M, faceUp: true };
const CARD = { kind: 'card' };
const GY = 'graveyard';
const FIELD = ['monsters', 'spelltraps'];
const inGrave = { ...SELF, from: [GY] };
const FIST = { ...CARD, faceUp: true, anyOf: [{ named: 'Fire Fist' }, { named: 'Fire Formation' }] };

// The Synchro Monster just Summoned using this card, and when that card asks.
const made = (name) => pick('monsters', 'mine', { ...UP, frame: 'synchro', madeWith: name });
const used = (whenText) => ({ from: [GY], whenText });
const has = (name) => ({ filter: { names: [name] }, text: `"${name}"` });
const gains = 'If this card has "Number';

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

  'Mine Mole': some('If this card is sent to the Graveyard as a Synchro', [effect('If this card is sent to the Graveyard as a Synchro Material Monster of a Beast-Type monster, draw 1 card.', [{ do: 'draw', n: 1 }], used('if this card is sent to the Graveyard for the Synchro Summon of a Beast-Type monster'))]),
  'Darksea Rescue': some('If this card is used for a Synchro Summon', [effect('If this card is used for a Synchro Summon and sent to the Graveyard, the owner of this card draws 1 card.', [{ do: 'draw', n: 1 }], used('if this card is sent to the Graveyard for a Synchro Summon'))]),
  'Flare Resonator': some('A Synchro Monster that used this card', [effect('A Synchro Monster that used this card as a Synchro Material gains 300 ATK.', [stats(made('Flare Resonator'), 300, 0, null)], used('if this card is sent to the Graveyard for a Synchro Summon'))]),
  'Hyper Synchron': some('If this card is sent to the Graveyard for the Synchro', [effect('If this card is sent to the Graveyard for the Synchro Summon of a Dragon-Type monster: That monster gains 800 ATK, also banish that face-up monster during the End Phase.', [
    stats(made('Hyper Synchron'), 800, 0, null), { do: 'later', at: 'end', thisTurn: true, kind: 'banish' }], used('if this card is sent to the Graveyard for the Synchro Summon of a Dragon-Type monster'))]),
  'Bri Synchron': some('If this card is sent to the Graveyard as a Synchro', [effect('If this card is sent to the Graveyard as a Synchro Material, until the end of this turn, the Synchro Monster that used this card as a Synchro Material gains 600 ATK, but its effects are negated.', [
    stats(made('Bri Synchron'), 600, 0, 'turn'), { do: 'negate', pick: made('Bri Synchron'), untilEndOfTurn: true }], used('if this card is sent to the Graveyard for a Synchro Summon'))]),
  'Counselor Lily': some('When this card is sent to the Graveyard for a Synchro', [effect('When this card is sent to the Graveyard for a Synchro Summon, you can pay 500 Life Points to have that Synchro Monster gain 1000 ATK until the End Phase.', [
    lp('me', -500, { cost: true }), stats(made('Counselor Lily'), 1000, 0, 'turn')], used('if this card is sent to the Graveyard for a Synchro Summon'))]),
  'Number C9: Chaos Dyson Sphere': some([gains, 'Once per turn: You can detach any number'], [effect('Once per turn: You can detach any number of Xyz Materials from this card; inflict 800 damage to your opponent for each.', [
    { do: 'detach', n: 1, cost: true, anyNumber: true }, lp('opponent', -800, { per: { moved: true, text: 'material detached' } })], { ...once(1), materialNeeds: has('Number 9: Dyson Sphere') })]),
  'Number C92: Heart-eartH Chaos Dragon': some([gains, 'Once per turn: You can detach 1 Xyz Material from this card; negate', 'This activation and effect cannot be negated'], [effect('Once per turn: You can detach 1 Xyz Material from this card; negate the effects of all face-up cards your opponent currently controls, until the end of this turn. This activation and effect cannot be negated.', [
    detach(1), { do: 'negate', pick: all('monsters', 'theirs', UP), untilEndOfTurn: true }, { do: 'negate', pick: all('spelltraps', 'theirs', { ...CARD, faceUp: true }), untilEndOfTurn: true }], { ...once(1), noResponse: true, materialNeeds: has('Number 92: Heart-eartH Dragon') })]),
  'Number C96: Dark Storm': some([gains, 'Once per battle'], [
    ...['attacks', 'attackTargeted'].map((trigger) => effect("Once per battle, during either player's turn, when an attack is declared involving this card and an opponent's monster: You can detach 1 Xyz Material from this card; the ATK of the opponent's monster becomes 0, and if it does, this card gains ATK equal to the original ATK of the opponent's monster.", [
      detach(1), stats(battled(UP), 0, 0, null, { set: { atk: 0 } }), stats('self', 0, 0, null, { equal: { of: 'last', stats: ['atk'], from: ['atk'], original: true, half: false, sign: 1, set: false }, ifDone: true })],
    { trigger, ...(trigger === 'attacks' ? { onMonster: true } : {}), materialNeeds: has('Number 96: Dark Mist') }))]),

  'The Fabled Ganashia': some(['If this card is discarded to the', 'If Summoned this way, it gains 200'], [effect('If this card is discarded to the GY: Special Summon it. If Summoned this way, it gains 200 ATK, but banish it when it leaves the field.', [
    summon(inGrave, null, { gainOnSummon: { atk: 200, def: 0 }, banishOnLeave: true })], { from: [GY], trigger: 'graveyard', fromHand: true })]),
  'Chain Dog': some(['If this card is in the Graveyard', 'You must control exactly 2 Beast'], [effect('If this card is in the Graveyard: You can Special Summon this card, and if you do, banish it when it leaves the field. You must control exactly 2 Beast-Type monsters.', [
    summon(inGrave, null, { banishOnLeave: true })], { from: [GY], boardNeeds: [{ side: 'mine', filter: { ...UP, race: 'Beast' }, min: 2, exactly: true }] })]),
  'Strong Wind Dragon': some('If this card is Tribute Summoned by Tributing', [effect('If this card is Tribute Summoned by Tributing a Dragon-Type monster: It gains ATK equal to half the original ATK of the Tributed monster.', [
    stats('self', 0, 0, null, { halfTributed: 'Dragon', say: 'This card gains half the ATK of the Dragon Tributed for it' })], { whenText: 'if this card is Tribute Summoned by Tributing a Dragon-Type monster' })]),
};
