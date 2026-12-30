// The remaining cards, by what they share: a Special Summon with a restriction, the Arcana Force
// coin tosses, and the one-sentence effects the existing steps can carry out.
import { SELF, pick, target, all, battled, move, summon, destroy, stats, lp, effect, spell, once, some, hard } from './kit.js';

const M = { kind: 'monster' };
const UP = { ...M, faceUp: true };
const CARD = { kind: 'card' };
const GY = 'graveyard';
const FIELD = ['monsters', 'spelltraps'];
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const inHand = { ...SELF, from: ['hand'] };
const cost = { cost: true };
const kills = { trigger: 'battleKill' };
const destroyedByBattle = { from: [GY], trigger: 'graveyard', fromField: true, destroyed: true, cause: 'battle' };
const lock = (kind, say, more = {}) => ({ do: 'turnLock', kind, say, ...more });

// The Arcana Force monsters: the face that came up stays with the card (card.arcana).
const arcana = (heads, tails) => effect('When this card is Summoned: Toss a coin and apply the result while it is face-up on the field.', [{ do: 'coin', times: 1, atLeast: 1, wrong: true },
  { do: 'mark', self: true, set: { arcana: 'heads' }, coinRight: true, say: `Heads: ${heads}` }, { do: 'mark', self: true, set: { arcana: 'tails' }, coinWrong: true, say: `Tails: ${tails}` }], { trigger: 'summoned', how: 'any' });
const heads = { ownNeeds: { arcana: 'heads' } };
const tails = { ownNeeds: { arcana: 'tails' } };
const foeNormal = 'when your opponent Normal Summons or Sets a monster';

export default {
  // ---- a coin toss that stays with the card ----
  'Arcana Force III - The Empress': some(['When this card is Summoned, toss a coin', 'Tails: Each time your opponent Normal Summons'], [arcana('each time your opponent Normal Summons or Sets a monster, you can Special Summon an "Arcana Force" monster from your hand', 'each time your opponent Normal Summons or Sets a monster, send a card from your hand to the Graveyard'),
    effect('Each time your opponent Normal Summons or Sets a monster, you can Special Summon 1 "Arcana Force" monster from your hand.', [summon(pick('hand', 'mine', { ...M, named: 'Arcana Force' }))], { whenText: foeNormal, ...heads }),
    effect('Each time your opponent Normal Summons or Sets a monster, send 1 card from your hand to the Graveyard.', [move(pick('hand', 'mine', CARD), GY)], { whenText: foeNormal, ...tails })]),
  'Arcana Force VII - The Chariot': some(['When this card is Summoned, toss a coin', 'Tails: Your opponent gains control'], [
    effect('When this card is Summoned: Toss a coin and apply the result while it is face-up on the field.', [{ do: 'coin', times: 1, atLeast: 1, wrong: true },
      { do: 'mark', self: true, set: { arcana: 'heads' }, coinRight: true, say: 'Heads: if this card destroys a monster by battle, you can Special Summon that monster to your field' },
      { do: 'mark', self: true, set: { arcana: 'tails' }, coinWrong: true, say: 'Tails: your opponent gains control of this card' }, move(SELF, 'field', { give: true, coinWrong: true })], { trigger: 'summoned', how: 'any' }),
    effect("If this card destroys an opponent's monster by battle, you can Special Summon that monster to your side of the field.", [summon({ ...battled(), from: [GY] })], { ...kills, ...heads })]),
  // ---- Special Summons with a restriction ----
  'Wicked Rebirth': some(['Activate this card by paying 800', 'Its effects are negated, also', 'When this card leaves the field', 'When that monster is destroyed'], [spell('Activate this card by paying 800 LP, then target 1 Synchro Monster in your Graveyard; Special Summon it in Attack Position. Its effects are negated, also it cannot declare an attack this turn. When this card leaves the field, destroy that monster. When that monster is destroyed, destroy this card.', [
    lp('me', -800, cost), summon(pick(GY, 'mine', { ...M, frame: 'synchro' }, { target: true }), 'attack', { bond: true, negateSummoned: true, noAttackThisTurn: true })])]),
  'Ritual Foregone': some(['Pay 1000 LP'], [spell('Pay 1000 LP; Special Summon 1 Ritual Monster from your hand, but it cannot attack, also destroy it during the End Phase.', [
    lp('me', -1000, cost), summon(pick('hand', 'mine', { ...M, frame: 'ritual' }), null, { noAttack: true, endPhase: 'destroy' })], hard())]),
  'Aquamirror Illusion': { effects: [spell('Special Summon 1 "Gishki" Ritual Monster from your hand. It cannot attack, and is returned to the hand during the End Phase.', [
    summon(pick('hand', 'mine', { ...M, named: 'Gishki', frame: 'ritual' }), null, { noAttack: true, endPhase: 'hand' })])] },
  'Evolsaur Vulcano': some(['When this card is Special Summoned by the effect', 'It cannot declare an attack'], [effect('When this card is Special Summoned by the effect of an "Evoltile" monster: You can target 1 "Evolsaur" monster in your Graveyard; Special Summon that target. It cannot declare an attack.', [
    summon(pick(GY, 'mine', { ...M, named: 'Evolsaur' }, { target: true }), null, { noAttack: true })], { whenText: 'when this card is Special Summoned by the effect of an "Evoltile" monster' })]),
  'Radius, the Half-Moon Dragon': some(['If your opponent controls a face-up Xyz', "If you do, this card's Level becomes 8"], [effect("If your opponent controls a face-up Xyz Monster, you can Special Summon this card (from your hand). If you do, this card's Level becomes 8.", [
    summon(inHand, null, { levelOnSummon: 8 })], { from: ['hand'], boardNeeds: [{ side: 'theirs', min: 1, filter: { ...UP, frame: 'xyz' } }], ...MAIN })]),
  'Zenmailfunction': { effects: [spell('Target 1 "Wind-Up" monster in your Graveyard; Special Summon it in face-up Defense Position. Its effect(s) is negated, and it cannot be Tributed or used as a Synchro Material Monster.', [
    summon(pick(GY, 'mine', { ...M, named: 'Wind-Up' }, { target: true }), 'defense', { negateSummoned: true, noTribute: true, noSynchroMaterial: true })])] },
  'Mustering of the Dark Scorpions': { effects: [spell('If you control a face-up "Don Zaloog": You can Special Summon any number of "Dark Scorpion" monsters from your hand, but only 1 copy of each.', [
    summon(pick('hand', 'mine', { ...M, named: 'Dark Scorpion' }, { n: 5, upTo: true, differentNames: true }))], { boardNeeds: [{ side: 'mine', min: 1, filter: { ...UP, names: ['Don Zaloog'] } }] })] },
  // ---- one effect, one sentence ----
  'Falchion Beta': some('Send 1 LIGHT Machine-Type monster', [effect('Send 1 LIGHT Machine-Type monster with 1200 or less ATK from your Deck to your Graveyard.', [
    move(pick('deck', 'mine', { ...M, attribute: 'LIGHT', race: 'Machine', atkMax: 1200 }), GY)], { ...kills, choice: "If this card destroys an opponent's monster by battle: Activate 1 of these effects." })]),
  'Gimmick Puppet Egg Head': some(["This card's Level becomes 8", 'You can discard 1 "Gimmick Puppet"', 'Inflict 800 damage'], [
    effect('Discard 1 "Gimmick Puppet" monster: Inflict 800 damage to your opponent.', [move(pick('hand', 'mine', { ...M, named: 'Gimmick Puppet' }), GY, { cost: true, discard: true }), lp('opponent', -800)], { ...hard(), choice: 'You can discard 1 "Gimmick Puppet" monster, then activate 1 of these effects;' }),
    effect("Discard 1 \"Gimmick Puppet\" monster: This card's Level becomes 8 until the End Phase.", [move(pick('hand', 'mine', { ...M, named: 'Gimmick Puppet' }), GY, { cost: true, discard: true }), { do: 'level', pick: SELF, set: 8, untilEndPhase: true }], { ...hard(), choice: 'You can discard 1 "Gimmick Puppet" monster, then activate 1 of these effects;' })]),
  'Elemental HERO Poison Rose': some('Each time this card inflicts Battle Damage', [effect('Each time this card inflicts Battle Damage to your opponent: It gains 200 ATK and loses 200 DEF.', [stats('self', 200, -200)], { trigger: 'battleDamage', noResponse: true })]),
  'Nitro Unit': some('When the equipped monster is destroyed by battle', [effect('When the equipped monster is destroyed by battle and sent to the Graveyard, inflict damage to your opponent equal to the ATK of the equipped monster.', [
    { do: 'choose', pick: { ...battled(), from: [GY] } }, lp('opponent', 0, { equalTo: 'atk', sign: -1 })], { from: [GY], whenText: 'when the equipped monster is destroyed by battle and sent to the Graveyard' })]),
  'Factory of 100 Machines': { effects: [spell('Remove from play all "Morphtronic" monsters from your Graveyard. Target face-up Machine-Type monster you control gains 200 ATK for each card removed, until the End Phase.', [
    move(all(GY, 'mine', { ...M, named: 'Morphtronic' }), 'banished'), stats(target('mine', { race: 'Machine' }), 200, 0, 'turn', { perMoved: true })])] },
  'Space Gift': { effects: [spell('Draw 1 card for each different "Neo-Spacian" name on the monsters you control.', [
    { do: 'draw', n: 1, per: { places: [{ zone: 'monsters', side: 'mine' }], filter: { ...UP, named: 'Neo-Spacian' }, distinct: true, text: '"Neo-Spacian" monster you control with a different name' } }])] },
  'Foolish Return': { effects: [spell("Select 1 card in your opponent's Graveyard. Return it to the Deck.", [move(pick(GY, 'theirs', CARD, { target: true }), 'deck')])] },
  'Battle Tuned': { effects: [spell("Remove from play 1 Tuner monster from your Graveyard. Target face-up monster you control gains ATK equal to the removed monster's ATK.", [
    move(pick(GY, 'mine', { ...M, frame: 'tuner' }), 'banished'), stats(target('mine'), 0, 0, null, { equal: { of: 'last', stats: ['atk'], from: 'atk' } })])] },
  'Judgment of Thunder': { effects: [spell('Activate only when you Summon a Thunder-Type monster(s). Destroy 1 card your opponent controls.', [destroy(pick(FIELD, 'theirs', CARD))], { whenText: 'when you Summon a Thunder-Type monster' })] },
  'Ignition Beast Volcannon': some('When this card is Fusion Summoned', [effect('When this card is Fusion Summoned: You can target 1 monster your opponent controls; destroy that target, also destroy this card, then if both monsters were destroyed, inflict damage to your opponent equal to the ATK of the monster in the Graveyard that was targeted by this effect.', [
    destroy(SELF), destroy(target('theirs', { faceUp: undefined }), { ifDone: true }), lp('opponent', 0, { equalTo: 'atk', sign: -1, ifDone: true, needsPick: true })], { trigger: 'summoned', how: 'fusion' })]),
  'Mecha Phantom Beast Warbluran': some('If this card is sent to the Graveyard for the Synchro', [effect('If this card is sent to the Graveyard for the Synchro Summon of a Machine-Type monster: Special Summon 1 "Mecha Phantom Beast Token" (Machine-Type/WIND/Level 3/ATK 0/DEF 0), also, for the rest of this turn, you cannot Special Summon any other monsters, except WIND monsters.', [
    { do: 'token', n: 1, side: 'mine', token: { name: 'Mecha Phantom Beast Token', race: 'Machine', attribute: 'WIND', level: 3, atk: 0, def: 0 }, position: null },
    { do: 'remind', text: "You can't Special Summon other monsters this turn, except WIND monsters" }], { from: [GY], whenText: 'if this card is sent to the Graveyard for the Synchro Summon of a Machine-Type monster' })]),
  'Brotherhood of the Fire Fist - Boar': some('Once per turn, when a "Fire Fist" monster', [effect('Once per turn, when a "Fire Fist" monster is Special Summoned from your Extra Deck: You can Set 1 "Fire Formation" Spell Card directly from your Deck.', [
    { do: 'placeSpell', set: true, pick: pick('deck', 'mine', { kind: 'spell', named: 'Fire Formation' }), say: 'Set 1 "Fire Formation" Spell from your Deck' }], { ...once(5), whenText: 'when a "Fire Fist" monster is Special Summoned from your Extra Deck' })]),
  'D - Time': { effects: [spell('When a face-up "Elemental HERO" monster you control leaves the field: Add 1 "Destiny HERO" monster from your Deck to your hand whose Level is less than or equal to that "Elemental HERO" monster\'s original Level.', [
    move(pick('deck', 'mine', { ...M, named: 'Destiny HERO' }, { levelUpToBattled: true }), 'hand')], { whenText: 'when a face-up "Elemental HERO" monster you control leaves the field' })] },
  'Masked Ninja Ebisu': some('Once per turn, if you control a face-up "Ninja"', [effect('Once per turn, if you control a face-up "Ninja" monster other than "Masked Ninja Ebisu": Return a number of your opponent\'s Spell/Trap Cards to the hand, equal to the number of "Ninja" monsters you control, also every face-up "Goe Goe the Gallant Ninja" you control can attack your opponent directly this turn.', [
    move(pick('spelltraps', 'theirs', { kind: 'spelltrap' }, { countOf: { places: [{ zone: 'monsters', side: 'mine' }], filter: { ...UP, named: 'Ninja' }, text: '"Ninja" monsters you control' } }), 'hand'),
    { do: 'attackDirect', pick: all('monsters', 'mine', { ...UP, names: ['Goe Goe the Gallant Ninja'] }) }], { ...once(), ...MAIN, boardNeeds: [{ side: 'mine', min: 1, filter: { ...UP, named: 'Ninja', except: 'Masked Ninja Ebisu' } }] })]),
};
