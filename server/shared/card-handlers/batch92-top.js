// Relays, fog and the Wicked Avatar: what a monster brings with it, and what its leaving costs.
import { SELF, pick, summon, effect, spell, some, once } from './kit.js';

const M = { kind: 'monster' };
const GY = 'graveyard';
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const UP = { kind: 'monster', faceUp: true };
const DOWN = { kind: 'spelltrap', faceDown: true };

const chow = (kind) => effect(`Once per turn: Declare ${kind === 'spell' ? 'Spell' : 'Trap'}, then target 1 Set card in your opponent's Spell & Trap Zone; look at it, and if it is a ${kind === 'spell' ? 'Spell' : 'Trap'} Card, it cannot be activated this turn.`, [
  { do: 'choose', reveal: true, pick: pick('spelltraps', 'theirs', DOWN, { target: true }), say: `Declare ${kind === 'spell' ? 'Spell' : 'Trap'} and look at 1 Set card your opponent controls` },
  { do: 'turnLock', kind: 'thatCard', about: 'lastCards', ifLastIs: { kind }, say: `If it is a ${kind === 'spell' ? 'Spell' : 'Trap'}, it can't be activated this turn` }], { ...once(), ...MAIN, choice: 'chow' });

export default {
  'D.D. Unicorn Knight': some(['This card can only be Special Summoned if your opponent controls a monster', 'When this card is Special Summoned this way', 'Its effect are negated', 'You cannot Normal Summon or Set the turn you Special Summon this card'], [
    effect("If your opponent controls a monster and you control a face-up Tuner monster, you can Special Summon this card from your hand, then you can Special Summon 1 of your banished Level 3 or lower non-Tuner monsters, but its effects are negated. You cannot Normal Summon or Set this turn.", [
      summon({ ...SELF, from: ['hand'] }), { do: 'turnLock', kind: 'noNormalSummon', say: "You can't Normal Summon or Set this turn" },
      summon(pick('banished', 'mine', { ...M, levelMin: 1, levelMax: 3, notTuner: true }), null, { optional: true, negateSummoned: true })], {
      from: ['hand'], ...MAIN, turnNeeds: { noNormal: true }, boardNeeds: [{ side: 'theirs', min: 1, filter: M }, { side: 'mine', min: 1, filter: { ...UP, sub: 'Tuner' } }] })]),
  'Chronomaly Aztec Mask Golem': some('During your turn, if you have activated a "Chronomaly" Spell Card previously this turn', [
    effect('During your turn, if you have activated a "Chronomaly" Spell Card previously this turn, you can Special Summon this card (from your hand).', [
      summon({ ...SELF, from: ['hand'] })], { from: ['hand'], ...MAIN, turnNeeds: { chronomalySpell: true } })]),
  'Branch!': some('When a Fusion Monster on the field is destroyed by battle or card effect', [
    spell('When a Fusion Monster on the field is destroyed by battle or card effect and sent to the Graveyard: You can target 1 of the Fusion Materials in your Graveyard that was used for its Fusion Summon; Special Summon it.', [
      summon(pick(GY, 'mine', M, { target: true, usedForBattled: true }), null, { say: 'Special Summon 1 of its Fusion Materials from your graveyard' })], { whenText: 'when a Fusion monster on the field is destroyed by battle or card effect and sent to the Graveyard', from: ['spelltraps'] })]),
  'Relay Soul': some('Special Summon 1 monster from your hand', [
    spell('Special Summon 1 monster from your hand. While it is face-up on your side of the field, you take no damage. When it leaves the field, your opponent wins the Duel.', [
      summon(pick('hand', 'mine', M), null, { markOnSummon: { relaySoul: true } })])]),
  'The Wicked Avatar': some('Your opponent cannot activate Spell or Trap Cards until the end of their 2nd turn', [
    effect('When this card is Normal Summoned: Your opponent cannot activate Spell or Trap Cards until the end of their 2nd turn.', [
      { do: 'turnLock', kind: 'noSpellTrapMine', theirs: true, turns: [0, 1, 2, 3], extra: { activateOnly: true }, say: "Your opponent can't activate Spells or Traps until the end of their 2nd turn" }], { trigger: 'summoned', how: 'normal', noResponse: true })]),
  'Cloudian - Nimbusman': some('When this card is Tribute Summoned', [
    effect('When this card is Tribute Summoned: Place 1 Fog Counter on it for each WATER monster you Tributed.', [
      { do: 'counter', n: 1, kind: 'Fog', perTributed: 'WATER', say: 'Place 1 Fog Counter on this card for each WATER monster Tributed for it' }], { trigger: 'summoned', how: 'tribute', noResponse: true, ownNeeds: { tributedWith: { attribute: 'WATER' } } })]),
  'Blackwing - Mistral the Silver Shield': some('If this card on the field is destroyed and sent to the Graveyard', [
    effect('If this card on the field is destroyed and sent to the Graveyard: The next battle damage you would take this turn becomes 0.', [
      { do: 'turnLock', kind: 'nextBattleZero', say: 'The next battle damage you would take this turn becomes 0' }], { from: [GY], trigger: 'graveyard', fromField: true, destroyed: true, noResponse: true })]),
  'Chow Len the Prophet': some('Once per turn: You can declare either Spell or Trap', [chow('spell'), chow('trap')]),
};
