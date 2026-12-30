// Battles that end badly for the other monster, attacks drawn to one monster, and a few copies.
import { SELF, pick, target, battled, move, summon, destroy, detach, effect, spell, some, once } from './kit.js';

const M = { kind: 'monster' };
const UP = { kind: 'monster', faceUp: true };
const GY = 'graveyard';
const mark = (p, set, say, more = {}) => ({ do: 'mark', pick: p, set, say, ...more });
const lure = (more = {}) => mark(pick('monsters', 'mine', M), { luresTurn: 'turn' }, "Your opponent's attacks must target it this turn", { sameTarget: true, ...more });
const IRON_CORE = "Iron Core of Koa'ki Meiru";

export default {
  'Razor Lizard': some('While you control another Reptile-Type monster', [
    effect('While you control another Reptile-Type monster, if this card attacks a face-down Defense Position monster: Destroy that monster without flipping it face-up.', [destroy(battled())], {
      trigger: 'damageStep', dsWhen: 'start', dsRole: 'attacker', dsFoe: { faceDown: true, defense: true }, dsSelf: {}, noResponse: true, boardNeeds: [{ side: 'mine', min: 1, other: true, filter: { ...UP, race: 'Reptile' } }] })]),
  'Bull Blader': some('When an attack is declared involving this card', [
    effect("When an attack is declared involving this card and an opponent's monster: During this battle, neither player takes any battle damage, also destroy the opponent's monster after damage calculation.", [
      { do: 'mark', self: true, set: { goringTurn: 'turn' }, say: 'No battle damage from this battle, and the other monster is destroyed after damage calculation' }], { trigger: 'damageStep', dsWhen: 'start', dsRole: 'any', dsFoe: {}, dsSelf: {} })]),
  'Full-Force Strike': some('Target 1 face-up monster you control; this turn', [
    spell("Target 1 face-up monster you control; this turn, it cannot be destroyed by battle, players take no battle damage from its attacks, and if it attacks an opponent's monster, destroy that opponent's monster after damage calculation.", [
      { do: 'protect', pick: target('mine'), battle: true },
      mark(pick('monsters', 'mine', UP), { fullForceTurn: 'turn' }, 'Its attacks do no battle damage this turn, and destroy the monster it attacks', { sameTarget: true })])]),
  'Kaminote Blow': some('If there is at least 1 face-up "Chu-Ske', [
    spell('Activate only if you control a face-up "Chu-Ske the Mouse Fighter", "Monk Fighter", or "Master Monk". Destroy the monster(s) that battle with these monsters this turn, at the end of each Damage Step.', [
      { do: 'turnLock', kind: 'kaminote', say: 'This turn, monsters that battle your "Chu-Ske the Mouse Fighter", "Monk Fighter" or "Master Monk" are destroyed' }],
    { boardNeeds: [{ side: 'mine', min: 1, filter: { ...UP, names: ['Chu-Ske the Mouse Fighter', 'Monk Fighter', 'Master Monk'] } }] })]),
  'One-Eyed Skill Gainer': some('You can detach 1 Xyz Material from this card to target', [
    effect("You can detach 1 Xyz Material from this card to target 1 face-up Xyz Monster your opponent controls; this card's name and original effect become the same as that monster.", [
      detach(), { do: 'copyCard', stays: true, pick: target('theirs', { frame: 'xyz' }), say: "This card has that monster's name and effects while it is face-up" }], { whileUp: true })]),
  'The Fabled Kudabbi': some('3+: Once per turn, during the End Phase', [
    effect('If you have 3 or more cards in your hand, during the End Phase: Destroy this card.', [destroy(SELF)], { trigger: 'phase', phase: 'end', turn: 'both', noResponse: true, boardNeeds: [{ handMin: 3 }] })]),
  'Cloning': some(['When your opponent Normal or Flip Summons a monster', 'When that target is destroyed'], [
    spell('When your opponent Normal or Flip Summons a monster that has a Level: Target that monster; Special Summon 1 "Clone Token" with the same original Type, Attribute, Level, ATK, and DEF. When that target is destroyed and sent to the GY, destroy this Token.', [
      { do: 'choose', pick: { ...battled(UP), target: true } },
      { do: 'token', n: 1, side: 'mine', token: { name: 'Clone Token', race: 'Warrior', attribute: 'LIGHT', level: 1, atk: 0, def: 0 }, position: null, copyOfLast: true, bornOfLast: true, say: 'Special Summon 1 "Clone Token" with the original Type, Attribute, Level, ATK and DEF of that monster' }],
    { trigger: 'otherSummoned', watched: { side: 'theirs', how: ['normal', 'flip'], filter: { ...UP, levelMin: 1 } } })]),
  'Pineapple Blast': some('When you Normal Summon a monster', [
    spell("When you Normal Summon a monster, if your opponent controls more monsters than you do: Destroy your opponent's monsters so that your opponent controls the same number of monsters as you (your opponent chooses which).", [
      { do: 'theirStep', step: destroy({ ...pick('monsters', 'mine', M), nGap: true }), say: 'Your opponent chooses monsters to destroy until they control as many as you' }],
    { trigger: 'otherSummoned', watched: { side: 'mine', how: ['normal'], filter: M }, boardNeeds: [{ more: true }] })]),
  'Dragunity Partisan': some(['When this card is Normal Summoned', 'While this card is equipped to a monster'], [
    effect('When this card is Normal Summoned: You can Special Summon 1 Winged Beast-Type "Dragunity" monster from your hand, then equip it with this card. It is treated as a Tuner while equipped with it.', [
      summon(pick('hand', 'mine', { ...M, race: 'Winged Beast', named: 'Dragunity' })),
      { do: 'equipSelf', pick: pick('monsters', 'mine', { ...M, named: 'Dragunity' }), sameTarget: true, ifDone: true, say: 'Equip this card to it' }], { trigger: 'summoned', how: 'normal' })]),
  [IRON_CORE]: some('During your Draw Phase, if this card is in your Graveyard', [
    effect('During your Draw Phase, if this card is in your Graveyard: You can send 1 "Koa\'ki Meiru" monster from your hand to the Graveyard to add this card to your hand.', [
      move(pick('hand', 'mine', { ...M, named: "Koa'ki Meiru" }), GY, { cost: true }), move({ ...SELF, from: [GY] }, 'hand')], { from: [GY], timing: { turn: 'mine', phases: ['draw'] } })]),
  'The Big Cattle Drive': some(['If you control a Beast, Beast-Warrior', 'You cannot activate other Spell/Trap Cards'], [
    spell('If you control a Beast, Beast-Warrior, or Winged Beast-Type monster: Draw 1 card for each of those Monster Types you control. You cannot activate other Spell/Trap Cards or effects this turn.', [
      { do: 'draw', n: 1, per: { places: [{ zone: 'monsters', side: 'mine' }], filter: { ...UP, anyOf: [{ race: 'Beast' }, { race: 'Beast-Warrior' }, { race: 'Winged Beast' }] }, distinct: 'race', text: 'Beast, Beast-Warrior and Winged Beast Type you control' } },
      { do: 'turnLock', kind: 'noSpellTrapMine', extra: { activateOnly: true }, say: "You can't activate other Spell or Trap Cards this turn" }],
    { boardNeeds: [{ side: 'mine', min: 1, filter: { ...UP, anyOf: [{ race: 'Beast' }, { race: 'Beast-Warrior' }, { race: 'Winged Beast' }] } }] })]),
  'Bounzer Guard': some(['Target 1 face-up "Bounzer" monster you control', "This turn, if an opponent's monster attacks"], [
    spell('Target 1 face-up "Bounzer" monster you control; this turn, it cannot be targeted by other card effects, or be destroyed by battle, and your opponent\'s attacks must target it.', [
      { do: 'protect', pick: target('mine', { named: 'Bounzer' }), battle: true },
      mark(pick('monsters', 'mine', UP), { untargetableTurn: 'turn', untargetableByAll: true, luresTurn: 'turn' }, "It can't be targeted by card effects this turn, and your opponent's attacks must target it", { sameTarget: true })])]),
  'Taunt': some(["Activate only during your opponent's Main Phase 1", 'While the selected card remains on the field'], [
    spell("Activate only during your opponent's Main Phase 1; select 1 monster on your side of the field. This turn, your opponent's monsters must select it as the attack target.", [
      { ...lure(), sameTarget: undefined }], { timing: { turn: 'opponent', phases: ['main1'] } })]),
  'Feather Shot': some('Target 1 face-up "Elemental HERO Avian" you control', [
    spell('Target 1 face-up "Elemental HERO Avian" you control; this turn it can attack as many times as the number of monsters you control when this card resolves, but cannot attack directly, and other monsters you control cannot attack this turn.', [
      { do: 'attackTwice', pick: target('mine', { names: ['Elemental HERO Avian'] }), extraMonsters: true, say: 'It can attack once for each monster you control this turn' },
      mark(pick('monsters', 'mine', UP), { noDirectTurn: 'turn' }, "It can't attack directly this turn", { sameTarget: true }),
      { do: 'turnLock', kind: 'onlyAttacker', about: 'last', say: 'Only that monster can attack this turn' }], { timing: { turn: 'mine', phases: ['main1', 'battle'] } })]),
};
