// Cards in saved Decks that the audit of 1 January 2027 found unfinished.
import { SELF, pick, target, all, move, summon, stats, effect, spell, some } from './kit.js';

const M = { kind: 'monster' };
const held = (min700) => ({ do: 'noAttackWhile', pick: target('theirs'), tie: true, say: `Target 1 monster your opponent controls: it ${min700 ? 'loses 700 ATK, and ' : ''}can't attack or change its battle position` });
export default {
  // The ATK: stat-rules.js. Answering an attack: attack-responses.js (tie).
  'Shadow Spell': some(['Activate this card by targeting 1 face-up monster your opponent controls', 'When it leaves the field, destroy this card'], [
    spell('Activate this card by targeting 1 face-up monster your opponent controls; it loses 700 ATK, also it cannot attack or change its battle position.', [held(true)], { whileUp: true })]),
  'Spellbinding Circle': some(['Activate this card by targeting 1 monster your opponent controls', 'When that monster is destroyed, destroy this card'], [
    spell('Activate this card by targeting 1 monster your opponent controls; it cannot attack or change its battle position.', [held(false)], { whileUp: true })]),
  // The search: top-rules.js, when the marked monster destroys one by battle.
  'Spellbook of Power': some(['Target 1 Spellcaster', 'And if it does, each time it destroys'], [
    spell('Target 1 Spellcaster monster you control; this turn, it gains 1000 ATK. And if it does, each time it destroys an opponent\'s monster by battle this turn: You can add 1 "Spellbook" Spell from your Deck to your hand.', [
      stats(target('mine', { race: 'Spellcaster' }), 1000, 0, 'turn', { powerBook: true })], { limit: { hard: true, per: 'turn', shared: 'activate', index: 0 } })]),
  // card.hitDirect: top-rules.js.
  'Silent Swordsman LV5': some(['During your next Standby Phase after this card inflicts battle damage'], [
    effect('During your next Standby Phase after this card inflicts battle damage to your opponent by a direct attack: You can send this face-up card to the Graveyard; Special Summon 1 "Silent Swordsman LV7" from your hand or Deck.', [
      move(SELF, 'graveyard', { cost: true }), summon(pick(['hand', 'deck'], 'mine', { ...M, named: 'Silent Swordsman LV7', exactName: true }))],
    { trigger: 'phase', phase: 'standby', turn: 'mine', timing: { turn: 'mine', phases: ['standby'] }, ownNeeds: { hitDirect: true } })]),
  // card.azureTurn: shields.js and restrictions.js (untargetableTurn).
  'Azure-Eyes Silver Dragon': some(['If this card is Special Summoned: Until the end of the next turn', '1 Tuner + 1+ non-Tuner Normal Monsters'], [
    effect('If this card is Special Summoned: Until the end of the next turn, neither player can target Dragon monsters you currently control with card effects, also they cannot be destroyed by card effects.', [
      { do: 'mark', pick: all('monsters', 'mine', { ...M, race: 'Dragon', faceUp: true }), set: { azureTurn: 'nextTurn', untargetableTurn: 'nextTurn', untargetableByAll: true }, say: "Until the end of the next turn, your Dragons can't be targeted or destroyed by card effects" }],
    { trigger: 'summoned', how: 'special' })]),
};
