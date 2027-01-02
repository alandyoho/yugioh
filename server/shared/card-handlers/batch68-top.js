// Battle, Summon and graveyard reactions that reuse steps the app already has.
import { SELF, pick, target, all, battled, move, summon, destroy, stats, lp, effect, spell, once, hard, MANY } from './kit.js';

const M = { kind: 'monster' };
const UP = { kind: 'monster', faceUp: true };
const CARD = { kind: 'card' };
const GY = 'graveyard';
const FIELD = ['monsters', 'spelltraps'];
const cost = { cost: true };
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const inHand = { ...SELF, from: ['hand'] };
const inGrave = { ...SELF, from: [GY] };
const count = (filter, text) => ({ per: { places: [{ zone: 'monsters', side: 'mine' }], filter, text } });
const hers = 'when this card is Special Summoned by the effect of a "Gladiator Beast" monster';

export default {
  // ---- battle ----
  'Des Counterblow': { effects: [spell("Destroy any monster that inflicts Battle Damage to a player's Life Points by attacking directly.", [destroy(battled())], { whenText: 'when a monster inflicts battle damage to a player by attacking directly (choose that monster)' })] },
  Flashbang: { effects: [spell('Activate only after damage calculation when a monster your opponent controls made a direct attack. It is now the End Phase of this turn.', [{ do: 'toEndPhase' }], { whenText: 'when a monster your opponent controls has made a direct attack' })] },
  'Lord British Space Fighter': { effects: [
    ['You can attack once again in a row.', { do: 'attackTwice', pick: SELF }],
    ['Select and destroy 1 Set card on the field.', destroy(pick(FIELD, 'either', { kind: 'card', faceDown: true }, { target: true }))],
    ['Special Summon 1 "Multi Token" (Machine-Type/LIGHT/Level 4/ATK 1200/DEF 1200).', { do: 'token', n: 1, side: 'mine', token: { name: 'Multi Token', race: 'Machine', attribute: 'LIGHT', level: 4, atk: 1200, def: 1200 }, position: null }],
  ].map(([words, step]) => effect(`If this card destroys an opponent's monster by battle: ${words}`, [step], { trigger: 'battleKill', choice: 'british' })) },
  'Brain Crusher': { effects: [effect("Once per turn, during the End Phase, if this card destroyed an opponent's monster by battle and sent it to the Graveyard this turn: You can target 1 of those destroyed monsters in the Graveyard; Special Summon that target.", [
    summon(pick(GY, 'either', { ...M, killedBySelf: true }, { target: true }))], { trigger: 'phase', phase: 'end', killed: true, ...once() })] },
  'Hero Counterattack': { effects: [spell('When an "Elemental HERO" monster you control is destroyed by battle: Your opponent chooses 1 random card from your hand, then, if it is an "Elemental HERO" monster, Special Summon it and destroy 1 monster your opponent controls.', [
    { do: 'choose', reveal: true, pick: pick('hand', 'mine', CARD, { random: true }), say: 'Reveal 1 random card from your hand' },
    summon(pick('hand', 'mine', M), null, { sameTarget: true, ifLastIs: { ...M, named: 'Elemental HERO' }, say: 'If it is an "Elemental HERO" monster, Special Summon it' }),
    destroy(pick('monsters', 'theirs', M), { ifLastIs: { ...M, named: 'Elemental HERO' }, say: 'and destroy 1 monster your opponent controls' })],
  { whenText: 'when an "Elemental HERO" monster you control is destroyed by battle', boardNeeds: [{ handMin: 1 }] })] },
  'Damage Vaccine Omega MAX': { effects: [spell('When you take damage by battle or by a card effect: Gain Life Points equal to the damage you took.', [{ do: 'lp', who: 'me', amount: 0, ofDamage: 1 }], { whenText: 'when you take damage' })] },
  'Dragunity Corsesca': { effects: [effect("While this card is equipped to a monster, if the equipped monster destroys an opponent's monster by battle: You can add 1 Level 4 or lower monster from your Deck to your hand with the same Type and Attribute as the equipped monster.", [
    { do: 'choose', pick: { equipped: true, from: ['monsters'], side: 'either', filter: M, n: 1 } },
    move(pick('deck', 'mine', { ...M, levelMin: 1, levelMax: 4 }, { raceOfLast: true, attributeOfLast: true }), 'hand')], { from: ['spelltraps'], trigger: 'equippedKill' })] },

  // ---- Summons ----
  'Urgent Tuning': { effects: [spell('During the Battle Phase: Synchro Summon 1 Synchro Monster using monsters you control.', [{ do: 'synchroNow', say: 'Synchro Summon using monsters you control' }], { timing: { turn: null, phases: ['battle'] } })] },
  'Tuner Capture': { effects: [spell('Activate only when your opponent Synchro Summons a monster. Special Summon 1 Tuner Monster used for that Synchro Summon from their Graveyard to your side of the field.', [
    summon(pick(GY, 'theirs', { ...M, sub: 'Tuner' }, { usedForBattled: true }))], { whenText: 'when your opponent Synchro Summons a monster' })] },
  'Sorciere de Fleur': { effects: [effect("When this card is Normal or Special Summoned: Target 1 monster in your opponent's Graveyard; Special Summon it to your side of the field. It cannot attack your opponent directly, and is destroyed during the End Phase of this turn.", [
    summon(pick(GY, 'theirs', M, { target: true }), null, { noDirectAttack: true, endPhase: 'destroy' })], { trigger: 'summoned', ...hard() })] },
  'Skull Conductor': { effects: [
    effect('If this card is face-up on the field at the end of the Battle Phase: Destroy this card.', [destroy(SELF)], { trigger: 'phase', phase: 'battleEnd', turn: 'both', noResponse: true }),
    effect('You can send this card from your hand to the Graveyard; Special Summon up to 2 Zombie-Type monsters from your hand whose combined ATK is exactly 2000.', [
      move(inHand, GY, cost), summon(pick('hand', 'mine', { ...M, race: 'Zombie' }, { n: 2, upTo: true, atkTotal: 2000 }))], { from: ['hand'], ...MAIN, boardNeeds: [{ handMin: 1 }] })] },
  'T.G. Recipro Dragonfly': { effects: [effect('Once per turn: You can target 1 other "T.G." Synchro Monster you control; send it to the Graveyard, then, if all the Synchro Monsters that were used for its Synchro Summon are in your Graveyard, you can Special Summon all of them.', [
    move(target('mine', { named: 'T.G.', frame: 'synchro' }, { notSelf: true }), GY), { do: 'summonMaterials', kind: 'synchro', only: 'synchro', optional: true }], { ...once(), ...MAIN })] },
  'Dragunity Aklys': { effects: [
    effect('When this card is Normal Summoned: You can Special Summon 1 "Dragunity" monster from your hand, then equip it with this card.', [
      summon(pick('hand', 'mine', { ...M, named: 'Dragunity' })), { do: 'equipSelf', pick: pick('monsters', 'mine', { ...M, named: 'Dragunity' }), sameTarget: true, ifDone: true, say: 'Equip this card to it' }], { trigger: 'summoned', how: 'normal' }),
    effect('When this card is sent to the Graveyard while equipped to a monster: Target 1 card on the field; destroy that target.', [destroy(pick(FIELD, 'either', CARD, { target: true }))], { from: [GY], whenText: 'when this card is sent to the Graveyard while equipped to a monster' })] },
  'Sand Moth': { effects: [effect('When this face-down Defense Position card is destroyed and sent to the Graveyard, except by battle: Special Summon it, and switch its original ATK and DEF.', [
    summon(inGrave), stats('self', 0, 0, null, { set: { atk: 'swapOriginal', def: 'swapOriginal' }, say: 'Switch its original ATK and DEF' })], { from: [GY], trigger: 'graveyard', fromField: true, destroyed: true, cause: 'effect', setMonster: true })] },
  'Fishborg Planter': { effects: [effect('Once, while this card is in the GY: You can send the top card of your Deck to the GY, then, if it is a WATER monster, Special Summon this card from the GY.', [
    { do: 'mark', pick: inGrave, set: { plantedOnce: true }, say: 'It can only do this once while it stays in the Graveyard' },
      { do: 'mill', n: 1 }, summon(inGrave, null, { ifLastIs: { ...M, attribute: 'WATER' }, say: 'If it is a WATER monster, Special Summon this card' })], { from: [GY], ...MAIN, ...hard(), ownNeeds: { notMarked: 'plantedOnce' } })] },

  // ---- the rest ----
  'Fairy Archer': { effects: [effect('During your Main Phase, you can inflict 400 damage to your opponent for each face-up LIGHT monster you control. This card cannot attack during the same turn you activate this effect.', [
    lp('opponent', -400, count({ ...UP, attribute: 'LIGHT' }, 'face-up LIGHT monster you control')), { do: 'selfNoAttack' }], { ...MAIN, ...hard(), ownNeeds: { attackedNow: false } })] },
  'Infernity Randomizer': { effects: [effect('Once per turn, while you have no cards in your hand, you can draw 1 card and reveal it. For a Monster Card, inflict damage to your opponent equal to its Level x 200. For a Spell or Trap Card, you take 500 damage.', [
    { do: 'draw', n: 1, show: true }, lp('opponent', 0, { levelTimes: -200, ifLastIs: M, say: 'If it is a monster, inflict damage equal to its Level x 200' }), lp('me', -500, { ifLastIs: { kind: 'spelltrap' } })], { ...once(), ...MAIN, boardNeeds: [{ hand: 'empty' }] })] },
  'The Stern Mystic': { effects: [effect('FLIP: Reveal all face-down cards on the field, then return them to their original positions.', [{ do: 'show', what: 'set', say: 'Your opponent sees your face-down cards' }, { do: 'look', setCards: true, setMonsters: true }], { trigger: 'flip' })] },
  'Gladiator Beast Octavius': { effects: [
    effect('When this card is Special Summoned by the effect of a "Gladiator Beast" monster: Target 1 face-down card in the Spell & Trap Zone; destroy that target.', [destroy(pick('spelltraps', 'either', { kind: 'card', faceDown: true }, { target: true }))], { whenText: hers }),
    effect('At the end of your Battle Phase, if this card attacked or was attacked: Shuffle this card into the Deck.', [move(SELF, 'deck')], { trigger: 'phase', phase: 'battleEnd', turn: 'mine', battledThisTurn: true, choice: 'octavius' }),
    effect('At the end of your Battle Phase, if this card attacked or was attacked: Discard 1 card.', [move(pick('hand', 'mine', CARD), GY, { discard: true })], { trigger: 'phase', phase: 'battleEnd', turn: 'mine', battledThisTurn: true, choice: 'octavius' })] },
  'Wheel of Prophecy': { effects: [effect('When this card is Special Summoned by the effect of a Spellcaster-Type monster: You can target any number of your banished "Spellbook" Spell Cards; shuffle them into the Deck, and if you do, return your other banished "Spellbook" Spell Cards to your Graveyard.', [
    move(pick('banished', 'mine', { kind: 'spell', named: 'Spellbook' }, { n: MANY, upTo: true, target: true }), 'deck'),
    move(all('banished', 'mine', { kind: 'spell', named: 'Spellbook' }), GY, { ifDone: true })], { whenText: 'when this card is Special Summoned by the effect of a Spellcaster-Type monster', ...hard() })] },
  "Kozaky's Self-Destruct Button": { effects: [
    spell('When this Set card is destroyed by your opponent: Inflict 1000 damage to them.', [lp('opponent', -1000)], { from: [GY], trigger: 'graveyard', fromField: true, destroyed: true, fromSet: true, byOpponent: true }),
    spell('When this Set card is destroyed by you: Take 1000 damage.', [lp('me', -1000)], { from: [GY], trigger: 'graveyard', fromField: true, destroyed: true, fromSet: true, byMe: true })] },
  'Card Shuffle': { effects: [
    spell('Once per turn: You can pay 300 Life Points; shuffle your Deck.', [lp('me', -300, cost), { do: 'shuffleDeck', say: 'Shuffle your Deck' }], { ...once(), ...MAIN, choice: 'shuffle' }),
    spell("Once per turn: You can pay 300 Life Points; shuffle your opponent's Deck.", [lp('me', -300, cost), { do: 'theirStep', step: { do: 'shuffleDeck', say: 'Shuffle your Deck' }, say: 'Your opponent shuffles their Deck' }], { ...once(), ...MAIN, choice: 'shuffle' })] },
};
