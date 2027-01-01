// Cards in saved Decks that the audit of 1 January 2027 found unfinished.
import { SELF, pick, target, all, move, summon, stats, effect, spell, some, detach } from './kit.js';

const M = { kind: 'monster' };
const held = (min700) => ({ do: 'noAttackWhile', pick: target('theirs'), tie: true, say: `Target 1 monster your opponent controls: it ${min700 ? 'loses 700 ATK, and ' : ''}can't attack or change its battle position` });
export default {
  // The battle effect is offered in the attack's own list (battle-tricks.js damageCalcOptions).
  'Armored Kappa': some(['Once per turn: You can detach 1 Xyz Material from this card; this card gains 1000 ATK or DEF', "During either player's Battle Step, while an attack involving your monster"], [
    ...['ATK', 'DEF'].map((stat) => effect(`Once per turn: You can detach 1 material; this card gains 1000 ${stat}.`, [detach(), stats('self', stat === 'ATK' ? 1000 : 0, stat === 'DEF' ? 1000 : 0)], { choice: 'kappa', limit: { per: 'turn', shared: 'kappa', index: 0 } })),
    effect("During either player's Battle Step, while an attack involving your monster is occurring: You can discard 1 card; for the rest of this turn, monsters you control cannot be destroyed by battle, also you take no battle damage.", [
      move(pick(['hand'], 'mine', {}), 'graveyard', { cost: true, discard: true, say: 'Discard 1 card' }),
      { do: 'lockSelf', kind: 'battleSafe', say: "Your monsters can't be destroyed by battle this turn" }, { do: 'lockSelf', kind: 'noBattleDamage', say: 'You take no battle damage this turn' }],
    { trigger: 'damageCalc', dcZones: ['monsters'], boardNeeds: [{ handMin: 1 }], limit: { hard: true, per: 'duel', index: 1 } })]),
  // Its negation: activation-responses.js. With no Tuner among them it can't attack this turn.
  'Shooting Star Dragon': some(['Once per turn: You can excavate the top 5 cards of your Deck', "Once per turn, during either player's turn, when a card or effect is activated that would destroy", "Once per turn, when an opponent's monster declares an attack", 'During the next End Phase: Special Summon this card'], [
    effect("Once per turn: You can excavate the top 5 cards of your Deck, shuffle them back in, also this card's maximum number of attacks per Battle Phase this turn equals the number of Tuner monsters excavated.", [
      { do: 'excavateTop', n: 5, tally: true, shuffleBack: true, filter: { ...M, frame: 'tuner' }, rest: 'top', say: 'Excavate the top 5 cards of your Deck and shuffle them back in' },
      { do: 'attackTwice', pick: SELF, attacksOfMoved: true, orNone: true, say: 'This card can attack as many times this turn as the Tuners you excavated' }], { limit: { per: 'turn', index: 0 } }),
    effect("Once per turn, when an opponent's monster declares an attack: You can banish this card, and if you do, negate the attack.", [
      move(SELF, 'banished', { comesBack: { when: 'end' } }), { do: 'negateAttack', ifDone: true }], { trigger: 'attackDeclared', limit: { per: 'turn', index: 1 } })]),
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
