// One-Tribute monsters' own effects, reveals and small reactions.
import { SELF, pick, target, all, battled, move, summon, destroy, stats, lp, effect, spell, once, hard, some } from './kit.js';

const M = { kind: 'monster' };
const UP = { kind: 'monster', faceUp: true };
const CARD = { kind: 'card' };
const GY = 'graveyard';
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const cost = { cost: true };
const tribute = { cost: true, tribute: true };
const inGrave = { ...SELF, from: [GY] };
const choose = (p, more = {}) => ({ do: 'choose', pick: p, ...more });
const IRON = { ...CARD, names: ["Iron Core of Koa'ki Meiru"] };
const ROBOT = { ...M, anyOf: [{ named: 'Super Defense Robot' }, { names: ['Orbital 7'] }] };

export default {
  'Painful Return': { effects: [spell('Your opponent chooses 1 monster in your Graveyard. During the End Phase, add that monster to your hand.', [
    { do: 'theirChoiceOf', pick: pick(GY, 'mine', M), say: 'Your opponent chooses 1 monster in your graveyard' }, { do: 'later', at: 'end', thisTurn: true, kind: 'toHand' }], { boardNeeds: [{ pile: GY, min: 1, filter: M }] })] },
  'Hieratic Seal From the Ashes': some(["Once per turn, during your opponent's turn: You can send 1", 'Once per turn, during your turn: You can target 1'], [
    spell('Once per turn, during your opponent\'s turn: You can send 1 "Hieratic" monster from your Deck to your Graveyard.', [move(pick('deck', 'mine', { ...M, named: 'Hieratic' }), GY)], { ...once(), timing: { turn: 'opponent', phases: null } }),
    spell('Once per turn, during your turn: You can target 1 of your banished "Hieratic" monsters; return that target to the Graveyard.', [move(pick('banished', 'mine', { ...M, named: 'Hieratic' }, { target: true }), GY)], { ...once(1), timing: { turn: 'mine', phases: null } })]),
  'Reptilianne Poison': { effects: [spell('Activate only if you control a face-up "Reptilianne" monster. Change 1 Defense Position monster your opponent controls to face-up Attack Position and reduce its ATK to 0.', [
    { do: 'position', pick: pick('monsters', 'theirs', { ...M, defense: true }), to: 'attack' }, stats(target('theirs'), 0, 0, null, { set: { atk: 0 }, sameTarget: true })], { boardNeeds: [{ side: 'mine', min: 1, filter: { ...UP, named: 'Reptilianne' } }] })] },
  'Worm Queen': some('Once per turn, you can Tribute 1 Reptile-Type "Worm"', [effect('Once per turn: You can Tribute 1 Reptile "Worm" monster to Special Summon 1 Reptile "Worm" monster from your Deck with a Level less than or equal to the Tributed monster.', [
    move(pick('monsters', 'mine', { ...M, named: 'Worm', race: 'Reptile' }), GY, tribute), summon(pick('deck', 'mine', { ...M, named: 'Worm', race: 'Reptile' }, { levelMaxOfLast: true }))], { ...once(), ...MAIN })]),
  'Super Defense Robot Elephan': some(['When this card is Normal Summoned: You can Special Summon 1', 'Once per turn: You can target 1 "Super Defense Robot"'], [
    effect('When this card is Normal Summoned: You can Special Summon 1 "Super Defense Robot" monster or "Orbital 7" from your hand.', [summon(pick('hand', 'mine', ROBOT))], { trigger: 'summoned', how: 'normal' }),
    effect('Once per turn: You can target 1 "Super Defense Robot" monster or "Orbital 7" you control; it becomes Level 8 until the end of this turn.', [{ do: 'level', pick: target('mine', ROBOT), set: 8, until: 'turn' }], { ...once(1), ...MAIN })]),
  'Chronomaly Colossal Head': { effects: ['defense', 'set'].map((to) => effect(`You can banish this card from your Graveyard to target 1 Level 3 or higher Attack Position monster on the field; change it to ${to === 'set' ? 'face-down' : 'face-up'} Defense Position.`, [
    move(inGrave, 'banished', cost), { do: 'position', pick: target('either', { levelMin: 3, attackPosition: true }), to }], { from: [GY], ...hard(), ...MAIN })) },
  'The Inexperienced Spy': { effects: [spell("Select and see 1 card in your opponent's hand.", [{ do: 'peekHand', say: "Look at 1 card in your opponent's hand" }])] },
  'Automatic Laser': { effects: [spell('When your opponent Normal or Special Summons a monster with 1000 or more ATK: Reveal 1 "Iron Core of Koa\'ki Meiru" in your hand; destroy that Summoned monster.', [
    choose(pick('hand', 'mine', IRON), { cost: true, reveal: true }), destroy(all('monsters', 'theirs', { ...UP, gained: true }), { say: 'Destroy every monster just Summoned with 1000 or more ATK' })], { whenText: 'when your opponent Normal or Special Summons a monster with 1000 or more ATK' })] },
  'Neo Flamvell Hedgehog': { effects: [
    effect("If this card is destroyed by battle: Banish 1 card in your opponent's Graveyard.", [move(pick(GY, 'theirs', CARD, { target: true }), 'banished')], { from: [GY], trigger: 'graveyard', fromField: true, cause: 'battle' }),
    effect('If this card on the field is destroyed by a card effect: Add 1 FIRE monster with 200 or less DEF from your Graveyard to your hand, except "Neo Flamvell Hedgehog".', [
      move(pick(GY, 'mine', { ...M, attribute: 'FIRE', defMax: 200, except: 'Neo Flamvell Hedgehog' }, { target: true }), 'hand')], { from: [GY], trigger: 'graveyard', fromField: true, cause: 'effect', destroyed: true })] },
  'Woodland Archer': some(['This card cannot be Special Summoned except by having', 'You can Tribute this card to add 1 Gemini'], [
    effect('If you have 2 or more Normal Monsters in your Graveyard: Special Summon this card from your hand.', [summon({ ...SELF, from: ['hand'] })], { from: ['hand'], ...MAIN, boardNeeds: [{ pile: GY, min: 2, filter: { ...M, frame: 'normal' } }] }),
    effect('You can Tribute this card to add 1 Gemini monster from your Deck to your hand.', [move(SELF, GY, tribute), move(pick('deck', 'mine', { ...M, sub: 'Gemini' }), 'hand')], MAIN)]),
  'Sylvan Bladefender': some(["When this card destroys an opponent's monster by battle", 'Otherwise, place it on the bottom'], [effect("When this card destroys an opponent's monster by battle: You can excavate the top card of your Deck; a Plant monster goes to the Graveyard, anything else to the bottom of your Deck.", [
    { do: 'excavateTop', n: 1, filter: { ...M, race: 'Plant' }, takeAll: true, to: GY, rest: 'bottom', say: 'Excavate the top card of your Deck: a Plant monster goes to the graveyard, anything else to the bottom of your Deck' }], { trigger: 'battleKill' })]),
  "Barkion's Bark": { effects: [spell('Activate only if you control a face-up "Naturia" monster. Your opponent cannot activate Trap Cards this turn.', [
    { do: 'turnLock', kind: 'noTraps', theirs: true, say: "Your opponent can't activate Trap Cards this turn" }], { boardNeeds: [{ side: 'mine', min: 1, filter: { ...UP, named: 'Naturia' } }] })] },
  'Great Spirit': some(['Once per turn, during your Main Phase, you can flip', 'When this card is Flip Summoned'], [effect('When this card is Flip Summoned: You can switch the original ATK and DEF of 1 face-up EARTH monster on the field until the end of this turn.', [
    stats(pick('monsters', 'either', { ...UP, attribute: 'EARTH' }), 0, 0, 'turn', { set: { atk: 'swapOriginal', def: 'swapOriginal' } })], { trigger: 'summoned', how: 'flip' }), effect('Once per turn, during your Main Phase: You can flip this card into face-down Defense Position.', [{ do: 'position', pick: SELF, to: 'set' }], { ...once(), ...MAIN })]),
  'Flamvell Commando': some('Once per turn, you can banish 1 monster', [effect("Once per turn: You can banish 1 monster in your Graveyard with 200 DEF to inflict damage to your opponent equal to that monster's ATK.", [
    move(pick(GY, 'mine', { ...M, defMin: 200, defMax: 200 }), 'banished', cost), lp('opponent', 0, { equalTo: 'atk', sign: -1 })], { ...once(), ...MAIN })]),
  'Scrap Hunter': { effects: [effect('Once per turn: You can select 1 face-up "Scrap" monster you control, except this card. Destroy it and send 1 Tuner monster from your Deck to the Graveyard.', [
    destroy(target('mine', { named: 'Scrap' }, { notSelf: true })), move(pick('deck', 'mine', { ...M, frame: 'tuner' }), GY, { ifDone: true })], { ...once(), ...MAIN })] },
  Interceptomato: { effects: [effect("During your opponent's turn: You can banish this card from your Graveyard; this turn, any effect damage you take becomes 0.", [
    move(inGrave, 'banished', cost), { do: 'lockSelf', kind: 'noEffectDamage', say: 'You take no effect damage this turn' }], { from: [GY], timing: { turn: 'opponent', phases: null } })] },
  'Burning Skull Head': { effects: [
    effect('When this card is Special Summoned from your hand: Inflict 1000 damage to your opponent.', [lp('opponent', -1000)], { trigger: 'summoned', how: 'special', summonedFromHand: true }),
    effect('You can banish this face-up card you control to return 1 banished "Skull Flame" to its owner\'s Graveyard.', [move(SELF, 'banished', cost), move(pick('banished', 'either', { ...M, names: ['Skull Flame'] }), GY)], { ...MAIN })] },
  'Steelswarm Girastag': some('When this card is Tribute Summoned by Tributing a', [effect('When this card is Tribute Summoned by Tributing a "Steelswarm" monster: You can target 1 card your opponent controls; send that target to the Graveyard and gain 1000 Life Points.', [
    move(pick(['monsters', 'spelltraps'], 'theirs', CARD, { target: true }), GY), lp('me', 1000, { ifDone: true })], { trigger: 'summoned', how: 'tribute', ownNeeds: { tributedWith: { named: 'Steelswarm' } } })]),
};
