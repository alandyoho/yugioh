// Cards that copy or follow another monster: a Token like a Synchro Monster, a Type taken from a Tribute Summon.
import { SELF, pick, target, all, move, summon, destroy, lp, effect, spell } from './kit.js';

const M = { kind: 'monster' };
const UP = { kind: 'monster', faceUp: true };
const GY = 'graveyard';
const ATTACKER = { attacker: true, from: ['monsters'], side: 'theirs', filter: {}, n: 1, all: false, upTo: false };
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const noBattlePhase = { do: 'turnLock', kind: 'noBattlePhase', say: "You can't conduct your Battle Phase this turn" };

export default {
  'Battle Waltz': { effects: [spell('Target 1 Synchro Monster you control; Special Summon 1 "Waltz Token" with the current Type, Attribute, Level, ATK and DEF of that monster. Neither player takes any battle damage from attacks involving this Token.', [
    { do: 'choose', pick: target('mine', { frame: 'synchro' }) },
    { do: 'token', n: 1, side: 'mine', token: { name: 'Waltz Token', race: 'Warrior', attribute: 'LIGHT', level: 1, atk: 0, def: 0 }, position: null, copyOfLast: true, copyNow: true, say: 'Special Summon 1 "Waltz Token" with the current Type, Attribute, Level, ATK and DEF of that monster' }])] },
  'Star Siphon': { effects: [spell('When a Synchro Monster is Special Summoned: Target 1 of them; Special Summon 1 "Siphon Token" (Spellcaster-Type/DARK/Level 1/ATK 0/DEF 0). Its Level becomes that monster\'s current Level and that monster\'s Level becomes 1.', [
    { do: 'choose', pick: pick('monsters', 'either', { ...UP, frame: 'synchro', gained: true }, { target: true }) },
    { do: 'token', n: 1, side: 'mine', token: { name: 'Siphon Token', race: 'Spellcaster', attribute: 'DARK', level: 1, atk: 0, def: 0 }, position: null, levelOfLast: true, say: 'Special Summon 1 "Siphon Token" with the current Level of that monster' },
    { do: 'level', pick: pick('monsters', 'either', { ...UP, frame: 'synchro' }), sameTarget: true, set: 1, ifDone: true, say: "That monster's Level becomes 1" }], { whenText: 'when a Synchro monster is Special Summoned' })] },
  'Illusory Snatcher': { effects: [effect('When you Tribute Summon a monster: You can Special Summon this card from your hand, and if you do, the Type, Attribute, and Level of this card become the same as that face-up Tribute Summoned monster.', [
    summon({ ...SELF, from: ['hand'] }), { do: 'choose', pick: { battled: true, from: ['monsters'], side: 'mine', filter: UP, n: 1, all: false, upTo: false }, ifDone: true },
    { do: 'mark', self: true, set: { kindNow: { race: 'last', attribute: 'last' } }, ifDone: true, say: 'Its Type and Attribute become those of that monster' }, { do: 'level', pick: SELF, set: 1, levelOfLast: true, say: 'Its Level becomes the Level of that monster' }],
  { from: ['hand'], whenText: 'when a monster is Tribute Summoned to your side of the field' })] },
  'Broken Blocker': { effects: [spell('When a Defense Position monster you control, whose DEF is higher than its ATK, is destroyed by battle: Special Summon up to 2 monsters with the same name as that monster from your Deck in face-up Defense Position.', [
    { do: 'choose', pick: { battled: true, from: [GY], side: 'mine', filter: M, n: 1, all: false, upTo: false } }, summon(pick('deck', 'mine', M, { n: 2, upTo: true, nameOfLast: true }), 'defense')], { whenText: 'when a Defense Position monster you control, whose DEF is higher than its ATK, is destroyed by battle' })] },
  'Flint Missile': { effects: [spell('Destroy 1 monster equipped with "Flint". You can return this card to your Deck instead of sending it to the Graveyard after it resolves.', [
    destroy(pick('monsters', 'either', M, { hasEquip: 'Flint' })), move({ ...SELF, from: ['spelltraps'] }, 'deck', { optional: true, say: 'Shuffle this card into your Deck instead of sending it to the graveyard' })])] },
  'ZERO-MAX': { effects: [spell('If you have no cards in your hand: Select 1 "Infernity" monster in your Graveyard; Special Summon it, and destroy all face-up monsters on the field with ATK lower than its ATK. You cannot conduct your Battle Phase this turn.', [
    summon(pick(GY, 'mine', { ...M, named: 'Infernity' }, { target: true })), destroy(all('monsters', 'either', UP, { atkBelowLast: true }), { ifDone: true, say: 'Destroy all face-up monsters with less ATK than that monster' }), noBattlePhase],
  { boardNeeds: [{ hand: 'empty' }], timing: { turn: 'mine', phases: ['main1', 'main2'] } })] },
  'Final Gesture': { effects: [spell('Target 1 face-up Level 3 monster you control; Special Summon 1 monster with the same name from your hand or Graveyard, but its effects are negated. During the End Phase of this turn, destroy the targeted monster.', [
    { do: 'choose', pick: target('mine', { level: 3 }) }, { do: 'later', at: 'end', thisTurn: true, kind: 'destroy', say: 'Destroy that monster during the End Phase' },
    summon(pick(['hand', GY], 'mine', M, { nameOfLast: true }), null, { negateSummoned: true })])] },
  'Gishki Chain': { effects: [effect('If this card is Normal Summoned: Look at the top 3 cards of your Deck; you can add 1 Ritual Monster or Ritual Spell Card among them to your hand, then place the rest on the top of your Deck in any order.', [
    { do: 'excavateTop', n: 3, look: true, filter: { kind: 'card', anyOf: [{ kind: 'monster', frame: 'ritual' }, { kind: 'spell', sub: 'Ritual' }] }, rest: 'top', say: 'Look at the top 3 cards of your Deck: you can add 1 Ritual Monster or Ritual Spell Card to your hand, and the rest go back on top in any order' }], { trigger: 'summoned', how: 'normal' })] },
  'Memory of an Adversary': { effects: [spell("When an opponent's monster declares an attack: You take damage equal to its ATK, and if you do, banish it. During the End Phase of your opponent's next turn, Special Summon it to your side of the field.", [
    { do: 'choose', pick: ATTACKER }, lp('me', 0, { equalTo: 'atk', sign: -1 }), move(ATTACKER, 'banished', { ifDone: true }), { do: 'later', at: 'end', whose: 'theirs', nth: 1, kind: 'toField', toMine: true, say: "Special Summon it to your side of the field during the End Phase of your opponent's next turn" }],
  { trigger: 'attackDeclared' })] },
  'Necro Defender': { effects: [effect("During your Main Phase, you can banish this card from your Graveyard to select 1 monster you control. Until your opponent's next End Phase, it cannot be destroyed by battle, and you take no Battle Damage from battles involving it.", [
    move({ ...SELF, from: [GY] }, 'banished', { cost: true }), { do: 'mark', pick: pick('monsters', 'mine', M, { target: true }), set: { necroGuard: { plus: 1 } }, say: "It can't be destroyed by battle and you take no battle damage from its battles, until your opponent's next End Phase" }], { from: [GY], ...MAIN })] },
  'Assault Revival': { effects: [spell('Banish 1 "Assault Mode Activate" from your Graveyard; destroy all monsters you control and Special Summon 1 "/Assault Mode" monster from your Graveyard, ignoring its Summoning conditions. Its effects are negated, it cannot be Tributed, and it is banished if it leaves the field.', [
    move(pick(GY, 'mine', { kind: 'card', names: ['Assault Mode Activate'] }), 'banished', { cost: true }), destroy(all('monsters', 'mine', M)),
    summon(pick(GY, 'mine', { ...M, named: '/Assault Mode' }), null, { negateSummoned: true, banishOnLeave: true, markOnSummon: { cannotTribute: true } })], { boardNeeds: [{ pile: GY, min: 1, filter: { ...M, named: '/Assault Mode' } }] })] },
  'The Agent of Judgment - Saturn': { effects: [effect('While your LP is higher than your opponent\'s: You can Tribute this card; inflict damage to your opponent equal to the difference. You must control a face-up "The Sanctuary in the Sky", and you cannot conduct your Battle Phase this turn.', [
    move(SELF, GY, { cost: true, tribute: true }), lp('opponent', 0, { lpGap: true, say: 'Inflict damage to your opponent equal to the difference between your LP and theirs' }), noBattlePhase], { ...MAIN, boardNeeds: [{ lpHigher: 1 }, { side: 'mine', row: 'st', min: 1, filter: { kind: 'card', faceUp: true, names: ['The Sanctuary in the Sky'] } }] })] },
};
