// Countdowns to an End Phase, effects at the end of the Battle Phase, and more one-sentence cards.
import { SELF, pick, target, all, battled, move, summon, destroy, lp, effect, spell, once, some } from './kit.js';

const M = { kind: 'monster' };
const UP = { ...M, faceUp: true };
const CARD = { kind: 'card' };
const GY = 'graveyard';
const FIELD = ['monsters', 'spelltraps'];
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const cost = { cost: true };
const inHand = { ...SELF, from: ['hand'] };
const none = (side, filter = M, more = {}) => ({ side, none: true, filter, ...more });
const levels = (p, more) => ({ do: 'level', pick: p, ...more });
// "during your Nth End Phase after activation": this turn's own End Phase is the first.
const inEndPhase = (nth, kind, say, more = {}) => ({ do: 'later', at: 'end', whose: 'mine', nth, counted: true, kind, say, ...more });
const atBattleEnd = (kind, say, more = {}) => ({ do: 'later', at: 'battleEnd', thisTurn: true, kind, say, ...more });
const atStart = (dsFoe) => ({ trigger: 'damageStep', dsWhen: 'start', dsRole: 'attacker', dsFoe, dsSelf: {} });
const bandage = { ...M, named: "Battlin' Boxer" };

export default {
  // ---- "your Nth End Phase after activation" ----
  Discord: some('Send this card to the Graveyard during', [spell('Send this card to the Graveyard during your 3rd End Phase after activation.', [inEndPhase(3, 'send', 'This card is sent to the Graveyard during your 3rd End Phase', { self: true })])]),
  'Resonant Destruction': some('Destroy this card during your 2nd End Phase', [spell('Destroy this card during your 2nd End Phase after activation.', [inEndPhase(2, 'destroy', 'This card is destroyed during your 2nd End Phase', { self: true })])]),
  'Nordic Relic Gungnir': { effects: [spell('Banish 1 "Aesir" or "Nordic" monster you control, then target 1 card on the field; destroy it, also during your 2nd End Phase after activation, return the monster you banished to activate this card to the field in face-up Attack Position.', [
    move(pick('monsters', 'mine', { ...UP, anyOf: [{ named: 'Aesir' }, { named: 'Nordic' }] }), 'banished', cost), inEndPhase(2, 'toField', 'The banished monster returns to the field during your 2nd End Phase'),
    destroy(pick(FIELD, 'either', CARD, { target: true, notSelf: true }))])] },
  // ---- the end of the Battle Phase ----
  'Scrap Worm': some('If this card attacks, it is destroyed', [effect('If this card attacks, it is destroyed at the end of the Battle Phase.', [atBattleEnd('destroy', 'This card is destroyed at the end of the Battle Phase', { self: true })], { trigger: 'attacks' })]),
  'Infected Mail': { effects: [effect('Once per turn: You can target 1 Level 4 or lower monster you control; it can attack your opponent directly this turn. Send it to the Graveyard at the end of the Battle Phase.', [
    { do: 'attackDirect', pick: target('mine', { levelMax: 4 }) }, atBattleEnd('send', 'That monster is sent to the Graveyard at the end of the Battle Phase')], { from: ['spelltraps'], ...once(), timing: { turn: 'mine', phases: ['main1', 'battle'] } })] },
  // ---- "destroy the monster ... without applying damage calculation" ----
  Nanobreaker: some('If this card attacks a face-up Level 3', [effect("If this card attacks a face-up Level 3 or lower monster, destroy the monster immediately with this card's effect without applying damage calculation.", [destroy(battled())], atStart({ faceUp: true, levelMax: 3 }))]),
  'Disc Fighter': some('If this card attacks a Defense Position monster', [effect("If this card attacks a Defense Position monster with DEF 2000 or more, destroy the monster with this card's effect without applying damage calculation.", [destroy(battled())], atStart({ defense: true, defMin: 2000 }))]),
  // ---- triggers ----
  'Gagaga Child': some('When you do: You can target 1 "Gagaga"', [effect('When you do: You can target 1 "Gagaga" monster you control with a different Level than this card; this card\'s Level becomes the Level of that monster.', [
    { do: 'choose', pick: target('mine', { named: 'Gagaga', notFrame: 'xyz' }, { notSelf: true, notLevelOfSelf: true }) }, levels(SELF, { set: 1, levelOfLast: true })], { whenText: 'if this card is Special Summoned this way' })]),
  'Nimble Musasabi': some('You can also Special Summon up to 2', [effect('When this card is destroyed by battle and sent to the Graveyard: You can Special Summon up to 2 "Nimble Musasabi" from your Deck to your opponent\'s side of the field in face-up Attack Position.', [
    summon(pick('deck', 'mine', { ...M, names: ['Nimble Musasabi'] }, { n: 2, upTo: true }), 'attack', { toTheirs: true })], { from: [GY], whenText: 'when this card is destroyed by battle and sent to the Graveyard' })]),
  'Karakuri Ninja mdl 339 "Sazank"': some('During the turn this card is flipped', [effect('During the turn this card is flipped face-up, it can attack your opponent directly.', [{ do: 'attackDirect', pick: SELF }], { trigger: 'flip' })]),
  'Shiba-Warrior Taro': some('When a card on the field is destroyed', [effect("When a card on the field is destroyed by battle or by a card effect, return this face-up card to its owner's hand.", [move(SELF, 'hand')], { whenText: 'when a card on the field is destroyed by battle or by a card effect' })]),
  'Paralyzing Chain': some('When a card(s) is sent from your opponent', [effect("When a card(s) is sent from your opponent's Deck to the Graveyard by a card effect, inflict 300 damage to your opponent.", [lp('opponent', -300)], { from: ['spelltraps'], whenText: "when a card is sent from your opponent's Deck to the Graveyard by a card effect" })]),
  'Light Spiral': some('Each time a card(s) is sent from your Deck', [effect('Each time a card(s) is sent from your Deck to the Graveyard by the effect of a "Lightsworn" monster, remove from play the top card of your opponent\'s Deck.', [{ do: 'millTheirs', n: 1, to: 'banished' }], { from: ['spelltraps'], whenText: 'when a card was sent from your Deck to the Graveyard by the effect of another "Lightsworn" monster you control' })]),
  'Snake Whistle': { effects: [spell('Activate only when a Reptile-Type monster you control is destroyed. Special Summon 1 Level 4 or lower Reptile-Type monster from your Deck.', [summon(pick('deck', 'mine', { ...M, race: 'Reptile', levelMax: 4 }))], { whenText: 'when a Reptile-Type monster you control is destroyed' })] },
  // ---- activated ----
  'Flash of the Forbidden Spell': { effects: [spell("Activate only when all of your opponent's Monster Card Zones are occupied by monsters. Destroy all monsters on your opponent's side of the field.", [destroy(all('monsters', 'theirs', M))], { boardNeeds: [{ side: 'theirs', min: 5, filter: M }] })] },
  'Tri-Blaze Accelerator': { effects: [
    spell('Activate only by sending 1 face-up "Blaze Accelerator" on your side of the field to the Graveyard.', [move(pick('spelltraps', 'mine', { ...CARD, faceUp: true, names: ['Blaze Accelerator'] }), GY, cost)]),
    spell('You can send 1 Pyro monster from your hand to the Graveyard; destroy 1 monster your opponent controls and inflict 500 damage to your opponent, but you cannot declare an attack this turn.', [
      move(pick('hand', 'mine', { ...M, race: 'Pyro' }), GY, cost), destroy(pick('monsters', 'theirs', M)), lp('opponent', -500), { do: 'turnLock', kind: 'noAttack', say: "You can't attack this turn" }])] },
  "Battlin' Boxer Big Bandage": some('Once per turn: You can target 1 "Battlin', [effect('Once per turn: You can target 1 "Battlin\' Boxer" monster in your Graveyard, or 1 of your banished "Battlin\' Boxer" monsters, that has a Level; all "Battlin\' Boxer" monsters you currently control become that monster\'s current Level.', [
    { do: 'choose', pick: pick([GY, 'banished'], 'mine', { ...bandage, notFrame: 'xyz' }, { target: true }) }, levels(all('monsters', 'mine', { ...bandage, faceUp: true, notFrame: 'xyz' }), { set: 1, levelOfLast: true })], { ...once(1), ...MAIN })]),
  Regulus: { effects: [effect('Once per turn, you can select 1 Field Spell Card in your Graveyard. Return it to the Deck.', [move(pick(GY, 'mine', { kind: 'spell', sub: 'Field' }, { target: true }), 'deck')], { ...once(), ...MAIN })] },
  'Hazy Flame Griffin': some('If your opponent controls a monster, and all', [effect('If your opponent controls a monster, and all the monsters (if any) on your side of the field and in your Graveyard are FIRE (and only FIRE), you can Special Summon this card (from your hand).', [summon(inHand)], { from: ['hand'], ...MAIN,
    boardNeeds: [{ side: 'theirs', min: 1, filter: M }, none('mine', { ...M, notAttribute: 'FIRE' }), none('mine', { ...M, notAttribute: 'FIRE' }, { pile: GY })] })]),
};
