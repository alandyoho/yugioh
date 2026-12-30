// The second thousand, second round.
import { SELF, pick, target, all, move, summon, destroy, lp, effect, spell, some, once, MANY, MOVED_N } from './kit.js';

const M = { kind: 'monster' };
const UP = { ...M, faceUp: true };
const CARD = { kind: 'card' };
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const EITHER = { timing: { turn: null, phases: null } };
const GY = 'graveyard';
const FIELD = ['monsters', 'spelltraps'];
const inHand = { ...SELF, from: ['hand'] };
const cost = { cost: true };
// "shuffles their entire hand into the Deck, then draws the same number of cards".
const reloadTheirs = [move(all('hand', 'theirs', CARD), 'deck'), { do: 'drawTheirs', n: 1, drawOfSide: 'theirs' }];
const peek = { do: 'choose', reveal: true, pick: pick(FIELD, 'theirs', { ...CARD, faceDown: true }, { target: true }) };
const noBattleDamage = { do: 'turnLock', kind: 'noBattleDamage', say: 'You take no battle damage this turn' };
const fromDamage = (text, after) => effect(text, [summon(inHand), ...after], { from: ['hand'], trigger: 'tookDamage', damage: 'effect', needsDamage: 'effect' });
const levelBy = (by) => effect(`Up to twice per turn: You can target 1 "Constellar" monster; ${by > 0 ? 'increase' : 'reduce'} its Level by 1.`, [
  { do: 'level', pick: target('either', { named: 'Constellar', levelMin: by > 0 ? 1 : 2 }), by }], { ...MAIN, choice: 'Up to twice per turn: You can target 1 "Constellar" monster', note: 'You can use this effect up to twice per turn' });

export default {
  'Token Sundae': some('Destroy all Tokens you control, then destroy cards', [spell('Destroy all Tokens you control, then destroy cards on the field up to the number of Tokens destroyed by this effect.', [
    destroy(all('monsters', 'mine', { ...M, frame: 'token' })), destroy(pick(FIELD, 'either', CARD, { n: MOVED_N, upTo: true }))])]),
  Geargiagear: some('Special Summon 2 "Geargiano" monsters', [spell('Special Summon 2 "Geargiano" monsters from your Deck and increase their Levels by 1.', [
    summon(pick('deck', 'mine', { ...M, named: 'Geargiano' }, { n: 2 }), null, { levelOnSummon: 1 })])]),
  'Summon Cloud': some(['Once per turn, during your Main Phase, if you don', 'If you Special Summon a monster from the Graveyard with this effect'], [
    spell('Once per turn, during your Main Phase, if you don\'t control any monsters, you can Special Summon 1 Level 4 or lower "Cloudian" monster from your hand.', [
      summon(pick('hand', 'mine', { ...M, named: 'Cloudian', levelMax: 4 }))], { ...once(), ...MAIN, boardNeeds: [{ side: 'mine', none: true, filter: M }] }),
    spell('Once per turn, during your Main Phase, if you don\'t control any monsters, you can Special Summon 1 Level 4 or lower "Cloudian" monster from either player\'s Graveyard, then destroy this card.', [
      summon(pick(GY, 'either', { ...M, named: 'Cloudian', levelMax: 4 })), destroy({ ...SELF, from: ['spelltraps'] }, { ifDone: true })], { ...once(), ...MAIN, boardNeeds: [{ side: 'mine', none: true, filter: M }] })]),
  'Symbols of Duty': some(['Send 1 Normal Monster you control to the Graveyard, then target 1 monster', 'When this card leaves the field, destroy the equipped monster'], [spell("Send 1 Normal Monster you control to the Graveyard, then target 1 monster in either player's Graveyard; Special Summon it and equip this card to it.", [
    move(pick('monsters', 'mine', { ...UP, frame: 'normal' }), GY, cost), summon(pick(GY, 'either', M, { target: true }), null, { bond: true })])]),

  // Hands and Decks.
  'Photon Leo': some('When this card is Normal Summoned: You can have your opponent shuffle', [effect('When this card is Normal Summoned: You can have your opponent shuffle their entire hand into the Deck, then they draw the same number of cards.', reloadTheirs, { trigger: 'summoned', how: 'normal' })]),
  'Disturbance Strategy': some('Your opponent shuffles their entire hand into the Deck', [spell('Your opponent shuffles their entire hand into the Deck, then draws the same number of cards.', reloadTheirs)]),
  'Mind Wipe': some('If your opponent has 3 or less cards in their hand', [spell('If your opponent has 3 or less cards in their hand: They shuffle their hand into the Deck, then draw the same number of cards.', reloadTheirs, { whenText: 'if your opponent has 3 or less cards in their hand' })]),
  'Fiber Jar': some('FLIP: Each player shuffles all cards from their hand', [effect('FLIP: Each player shuffles all cards from their hand, field, and Graveyard into the Deck, then draws 5 cards.', [
    move(all(['hand', ...FIELD, GY], 'either', CARD), 'deck'), { do: 'draw', n: 5 }, { do: 'drawTheirs', n: 5 }], { trigger: 'flip' })]),
  'Legacy Hunter': some(['When this card attacks a face-down Defense Position monster', 'Their Deck is then shuffled'], [effect('When this card attacks a face-down Defense Position monster and destroys it by battle: Your opponent returns 1 random card from their hand to their Deck.', [
    move(pick('hand', 'theirs', CARD, { random: true }), 'deck')], { trigger: 'battleKill', selfAttacked: true, whenText: 'if the monster it attacked was face-down' })]),
  'Mind Haxorz': some('Pay 500 Life Points; look at your opponent', [spell("Pay 500 Life Points; look at your opponent's hand and all Set cards on their side of the field.", [lp('me', -500, cost), { do: 'look' }, { do: 'look', setCards: true }])]),
  Patroid: some('Once per turn, during your Main Phase, you can look at 1 face-down', [effect('Once per turn, during your Main Phase, you can look at 1 face-down card your opponent controls.', [peek], { ...once(), ...MAIN })]),
  'Patrol Robo': some('During your Standby Phase: You can look at 1 face-down', [effect('During your Standby Phase: You can look at 1 face-down card your opponent controls.', [peek], { trigger: 'phase', phase: 'standby', turn: 'mine' })]),
  'Milla the Temporal Magician': some(['When this card is Normal Summoned: Target 1 Set card', 'Your opponent cannot activate Spell/Trap Cards in response'], [effect('When this card is Normal Summoned: Target 1 Set card your opponent controls; look at it.', [peek], { trigger: 'summoned', how: 'normal', noResponse: true })]),

  // Damage taken.
  'Eco, Mystical Spirit of the Forest': some("When you take damage from an opponent's card effect", [fromDamage("When you take damage from an opponent's card effect: You can Special Summon this card from your hand, and if you do, inflict the same damage to your opponent, also both players take no further effect damage this turn.", [
    lp('opponent', 0, { ofDamage: -1, ifDone: true }), { do: 'turnLock', kind: 'noEffectDamage', say: 'You take no effect damage this turn' }, { do: 'turnLock', kind: 'noEffectDamage', theirs: true, say: 'Your opponent takes no effect damage this turn' }])]),
  'Damage Mage': some('When you take damage from a card effect: You can Special Summon', [fromDamage('When you take damage from a card effect: You can Special Summon this card from your hand, and if you do, gain Life Points equal to the damage you took.', [lp('me', 0, { ofDamage: 1, ifDone: true })])]),

  // The turn's battles.
  'Frozen Soul': some('When your Life Points are at least 2000 lower', [spell("When your Life Points are at least 2000 lower than your opponent's: Skip your opponent's next Battle Phase.", [
    { do: 'turnLock', kind: 'noBattlePhase', theirs: true, turns: ['theirNext'], say: 'Your opponent skips their next Battle Phase' }], { whenText: "when your Life Points are at least 2000 lower than your opponent's" })]),
  'Delta Attacker': some('If there are 3 Normal Monsters of the same name', [spell("If there are 3 Normal Monsters of the same name on your side of the field: They can attack your opponent's Life Points directly this turn.", [
    { do: 'attackDirect', pick: pick('monsters', 'mine', { ...UP, frame: 'normal' }, { n: 3, sameName: true }) }], { boardNeeds: [{ side: 'mine', min: 3, filter: { ...UP, frame: 'normal' } }] })]),
  'Heroic Challenger - Swordshield': some("During either player's turn, if you control a face-up", [effect('During either player\'s turn, if you control a face-up "Heroic" monster: You can send this card from your hand to the Graveyard; for the rest of this turn, you take no Battle Damage and "Heroic" monsters you control cannot be destroyed by battle.', [
    move(inHand, GY, cost), noBattleDamage, { do: 'protect', battle: true, pick: all('monsters', 'mine', { ...UP, named: 'Heroic' }) }], { from: ['hand'], ...EITHER, boardNeeds: [{ side: 'mine', min: 1, filter: { ...UP, named: 'Heroic' } }] })]),
  'Infestation Pandemic': some('All face-up "lswarm" monsters you control are unaffected', [spell('All face-up "lswarm" monsters you control are unaffected by other Spell/Trap effects this turn.', [
    { do: 'unaffected', kinds: ['spell', 'trap'], pick: all('monsters', 'mine', { ...UP, named: 'lswarm' }) }])]),
  'Burst Breath': some('Tribute 1 Dragon-Type monster; destroy all face-up', [spell('Tribute 1 Dragon-Type monster; destroy all face-up monsters on the field whose DEF is less than or equal to the ATK the Tributed monster had on the field.', [
    move(pick('monsters', 'mine', { ...UP, race: 'Dragon' }), GY, { cost: true, tribute: true }), destroy(all('monsters', 'either', UP, { defUpToLastAtk: true }))])]),
  'Rainbow Path': some("When an opponent's monster declares an attack: Send 1", [{ ...spell('When an opponent\'s monster declares an attack: Send 1 "Crystal Beast" card from your Spell & Trap Zone to the Graveyard; negate the attack, then you can add 1 "Rainbow Dragon" or "Rainbow Dark Dragon" from your Deck to your hand.', [
    move(pick('spelltraps', 'mine', { ...CARD, named: 'Crystal Beast' }), GY, cost), { do: 'negateAttack' }, move(pick('deck', 'mine', { ...M, names: ['Rainbow Dragon', 'Rainbow Dark Dragon'] }), 'hand', { optional: true })], { trigger: 'attackDeclared' }) }]),
  'Synchro Barrier': some('Tribute 1 Synchro Monster you control', [spell('Tribute 1 Synchro Monster you control; you do not take any damage until the End Phase of the next turn.', [
    move(pick('monsters', 'mine', { ...UP, frame: 'synchro' }), GY, { cost: true, tribute: true }), { do: 'turnLock', kind: 'noDamage', turns: [0, 1], say: 'You take no damage until the end of the next turn' }])]),
  'Forced Ceasefire': some(['Discard 1 card from your hand', 'No Trap Cards can be activated until the end of this turn'], [spell('Discard 1 card; no Trap Cards can be activated until the end of this turn.', [
    move(pick('hand', 'mine', CARD), GY, { cost: true, discard: true }), { do: 'turnLock', kind: 'noTraps', extra: { both: true }, say: 'No Trap Cards can be activated this turn' }])]),
  'Blizzard Princess': some('After this card was Normal Summoned, your opponent cannot activate', [effect('After this card was Normal Summoned, your opponent cannot activate Spell/Trap Cards for the rest of that turn.', [
    { do: 'turnLock', kind: 'noSpellTrap', theirs: true, extra: { activateOnly: true }, say: "Your opponent can't activate Spell or Trap Cards this turn" }], { trigger: 'summoned', how: 'normal', noResponse: true })]),
  'Bottomless Shifting Sand': some(["At the end of your opponent's turn, destroy the face-up monster", 'During your own Standby Phase'], [spell("At the end of your opponent's turn, destroy the face-up monster with the highest ATK on the field.", [
    destroy(pick('monsters', 'either', { ...UP, extreme: { way: 'highest', stat: 'atk' } }))], { trigger: 'phase', phase: 'end', turn: 'theirs' }),
    spell('During your own Standby Phase, if you have 4 or less cards in your hand, this card is destroyed.', [destroy(SELF)], { trigger: 'phase', phase: 'standby', turn: 'mine', boardNeeds: [{ handMax: 4 }] })]),
  'Constellar Kaus': some(['Increase its Level by 1', 'Reduce its Level by 1'], [levelBy(1), levelBy(-1)]),
};
