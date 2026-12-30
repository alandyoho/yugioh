// Relays, fog and the Wicked Avatar: what a monster brings with it, and what its leaving costs.
import { pick, summon, effect, spell, some, once } from './kit.js';

const M = { kind: 'monster' };
const GY = 'graveyard';
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const DOWN = { kind: 'spelltrap', faceDown: true };

const chow = (kind) => effect(`Once per turn: Declare ${kind === 'spell' ? 'Spell' : 'Trap'}, then target 1 Set card in your opponent's Spell & Trap Zone; look at it, and if it is a ${kind === 'spell' ? 'Spell' : 'Trap'} Card, it cannot be activated this turn.`, [
  { do: 'choose', reveal: true, pick: pick('spelltraps', 'theirs', DOWN, { target: true }), say: `Declare ${kind === 'spell' ? 'Spell' : 'Trap'} and look at 1 Set card your opponent controls` },
  { do: 'turnLock', kind: 'thatCard', about: 'lastCards', ifLastIs: { kind }, say: `If it is a ${kind === 'spell' ? 'Spell' : 'Trap'}, it can't be activated this turn` }], { ...once(), ...MAIN, choice: 'chow' });

export default {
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
