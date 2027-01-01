// Cards remembered from an earlier step: the one this card banished, the Levels just moved, the monster given away.
import { SELF, pick, all, target, battled, move, summon, destroy, stats, lp, detach, effect, spell, once, some } from './kit.js';

const M = { kind: 'monster' };
const UP = { kind: 'monster', faceUp: true };
const CARD = { kind: 'card' };
const GY = 'graveyard';
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };

export default {
  'Armor Breaker': some(['While equipped to a monster by this'], [effect('While equipped to a monster by this effect, when that monster inflicts Battle Damage to your opponent, destroy 1 card on the field.', [
    destroy(pick(['monsters', 'spelltraps'], 'either', CARD))], { from: ['spelltraps'], whenText: 'when the equipped monster inflicts battle damage to your opponent' })]),
  'Dimension Gate': some(['Activate this card by targeting 1 monster', 'Target 1 monster you control', "When an opponent's monster declares a direct attack", 'If this card is sent to the Graveyard'], [
    spell('Activate this card by targeting 1 monster you control; banish that target face-up.', [move(target('mine', {}), 'banished', { holds: true })]),
    effect("When an opponent's monster declares a direct attack: You can send this face-up card on the field to the Graveyard.", [move({ ...SELF, from: ['spelltraps'] }, GY)], { from: ['spelltraps'], trigger: 'attackDeclared', onYourMonster: true, direct: true, orDirect: true }),
    effect("If this card is sent to the Graveyard: You can Special Summon the monster banished by this card's effect.", [summon(pick('banished', 'mine', { ...M, bannedBySelf: true }))], { from: [GY], whenText: 'if this card is sent to the Graveyard' })]),
  'Gotterdammerung': some(['Target 1 "Aesir" monster you control', "During your opponent's next End Phase"], [spell('Target 1 "Aesir" monster you control; give control of that monster to your opponent. During your opponent\'s next End Phase, destroy that monster, and if you do, banish all cards your opponent controls.', [
    move(target('mine', { named: 'Aesir' }), 'field', { give: true, position: 'keep' }), { do: 'later', at: 'end', whose: 'theirs', nth: 1, kind: 'destroy', banishAll: true, say: "During your opponent's next End Phase: destroy that monster, then banish all cards they control" }])]),
  'Unibird': { effects: [effect('You can banish this face-up card and 1 other face-up monster you control to select 1 Synchro Monster in your Graveyard with a Level less than or equal to the combined original Levels of the other 2 monsters. Special Summon that Synchro Monster.', [
    move(SELF, 'banished', { cost: true }), move(pick('monsters', 'mine', UP, { notSelf: true }), 'banished', { cost: true }),
    summon(pick(GY, 'mine', { ...M, frame: 'synchro' }, { target: true, levelMaxLastPlusSelf: true }))], MAIN)] },
  'Psychic Feel Zone': { effects: [spell('Select 2 of your banished monsters (1 Psychic Tuner and 1 Psychic non-Tuner), return them to the Graveyard, and Special Summon 1 Psychic Synchro Monster from your Extra Deck in Defense Position, whose Level equals the total Levels of the returned monsters.', [
    move(pick('banished', 'mine', { ...M, race: 'Psychic', frame: 'tuner' }), GY, { cost: true }), move(pick('banished', 'mine', { ...M, race: 'Psychic', notTuner: true }), GY, { cost: true }),
    summon(pick('extraDeck', 'mine', { ...M, race: 'Psychic', frame: 'synchro' }, { paid: true, levelSumOfLast: true }), 'defense')])] },
  'Scrap Lube': some(['Target 1 "Scrap" monster', 'Select 1 "Scrap" monster', 'Special Summon that monster', 'Its effects are negated', 'When this card is removed from the field', 'When that monster is removed'], [spell('Select 1 "Scrap" monster in your Graveyard. Special Summon that monster from the Graveyard. Its effects are negated. When either leaves the field, the other is destroyed.', [
    summon(pick(GY, 'mine', { ...M, named: 'Scrap' }, { target: true }), null, { bond: true, negateSummoned: true })])]),
  'Shogi Knight': some(['When this card is Normal Summoned', 'Otherwise, return it', 'When you destroy a Trap Card by this effect'], [effect("When this card is Normal Summoned: You can target 1 Set card in your opponent's Spell & Trap Card Zone; reveal that target, then destroy it if it is a Trap Card. If you do: You can Special Summon 1 Level 3 EARTH monster from your hand in face-up Defense Position.", [
    destroy(pick('spelltraps', 'theirs', { ...CARD, faceDown: true }, { target: true }), { onlyKind: 'trap', say: "Reveal 1 Set card in your opponent's Spell & Trap Zone, and destroy it if it is a Trap Card" }),
    summon(pick('hand', 'mine', { ...M, level: 3, attribute: 'EARTH' }), 'defense', { ifDone: true, optional: true })], { trigger: 'summoned', how: 'normal' })]),
  'Dark Diviner': some(['When this card declares an attack', 'This change lasts'], [effect("When this card declares an attack, if the ATK of the attack target is higher than this card: The ATK of the attack target becomes equal to this face-up card's current ATK until the end of the Battle Phase.", [
    stats({ ...battled(UP), aboveSelf: true }, 0, 0, 'battlePhase', { set: { atk: 'selfNow' }, say: "The attack target's ATK becomes equal to this card's" })], { trigger: 'attacks', onMonster: true, noResponse: true })]),
  'CXyz Coach Lord Ultimatrainer': some(['Once per turn: You can detach 1 Xyz Material', 'If this card has an Xyz Monster'], [effect('Once per turn: You can detach 1 Xyz Material from this card; draw 1 card and reveal it, then if it was a monster, inflict 800 damage to your opponent.', [
    detach(), { do: 'draw', n: 1, show: true }, lp('opponent', -800, { ifLastIs: { kind: 'monster' } })], { ...once(), ...MAIN, materialNeeds: { filter: { frame: 'xyz' }, text: 'an Xyz Monster as Xyz Material' } })]),
  'CXyz Skypalace Babylon': some(['Once per turn, if this card destroys a monster by battle', 'If this card has "Skypalace Gangaridai"', 'When this card destroys a monster by battle'], [effect("When this card destroys a monster by battle and sends it to the Graveyard: Inflict damage to your opponent equal to half the original ATK of the destroyed monster.", [
    { do: 'choose', pick: { battled: true, from: [GY], side: 'either', filter: M, n: 1, all: false, upTo: false } }, lp('opponent', 0, { equalTo: 'atk', original: true, half: true, sign: -1 })], { trigger: 'battleKill', noResponse: true }), effect('Once per turn, if this card destroys a monster by battle: You can detach 1 Xyz Material from this card; it can make a second attack in a row.', [
    detach(), { do: 'attackTwice', pick: SELF }], { ...once(1), trigger: 'battleKill', materialNeeds: { filter: { names: ['Skypalace Gangaridai'] }, text: '"Skypalace Gangaridai" as Xyz Material' } })]),
  'Unleash Your Power!': some(['All Gemini Monsters', 'During the End Phase of this turn'], [spell('All face-up Gemini Monsters you control are treated as Effect Monsters, and gain their effects. During the End Phase of this turn, Set those monsters.', [
    { do: 'mark', pick: all('monsters', 'mine', { ...UP, sub: 'Gemini' }), set: { geminiActive: true }, say: 'All Gemini Monsters you control are treated as Effect Monsters and gain their effects' },
    { do: 'later', at: 'end', thisTurn: true, kind: 'faceDown', say: 'During the End Phase of this turn, Set those monsters' }])]),
};
