// Cards the reader can't work out from their text (round 74).
import { MOVED_N, detach, effect, lp, move, once, pick, some, spell, summon } from './kit.js';

const M = { kind: 'monster' }, UP = { kind: 'monster', faceUp: true }, GY = 'graveyard';
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const leyvaten = { ...M, race: 'Dragon', notNames: ['Dragunity Arma Leyvaten'] };

export default {
  'Prepare to Strike Back': some(['Each time your opponent declares', 'If you call it wrong'], [
    spell('Each time your opponent declares a face-up Defense Position monster as an attack target, toss a coin and call it. Right: change the attacked monster to Attack Position. Wrong: take damage equal to the difference between the attacking monster\'s ATK and its DEF.', [
      { do: 'coin', times: 1, atLeast: 1, wrong: true },
      { do: 'position', pick: { battled: true, from: ['monsters'], side: 'mine', filter: M, n: 1, all: false, upTo: false }, to: 'attack', coinRight: true, say: 'Called right: change the attacked monster to Attack Position' },
      lp('me', 0, { overDef: -1, coinWrong: true, say: "Called wrong: take damage equal to the attacking monster's ATK minus the attacked monster's DEF" })],
    { whenText: 'when a face-up Defense Position monster you control is targeted for an attack' })]),
  'Mutant Mindmaster': some(['When this card declares an attack, you can take control', 'It cannot attack your opponent directly', 'Return it to your opponent'], [
    effect('When this card declares an attack, you can take control of 1 face-up Attack Position monster your opponent controls, and attack another of their monsters with it instead. It goes back at the end of the Battle Phase.', [
      { do: 'tradeAttack', how: 'lend', control: true, pick: pick('monsters', 'theirs', { ...UP, attackPosition: true }), say: 'Take control of 1 face-up Attack Position monster until the end of the Battle Phase; it attacks instead of this card' }],
    { trigger: 'attacks', theirsMin: 2 })]),
  'Dragunity Arma Leyvaten': some(['You can Special Summon this card from your hand or Graveyard', 'When this card is Normal or Special Summoned', "When this card is sent to the Graveyard by your opponent's card effect"], [
    effect('You can Special Summon this card from your hand or Graveyard by banishing 1 face-up monster you control equipped with a "Dragunity" card.', [
      move(pick('monsters', 'mine', UP, { wearsNamed: 'Dragunity' }), 'banished', { cost: true, say: 'Banish 1 face-up monster you control equipped with a "Dragunity" card' }),
      summon({ self: true, from: ['hand', GY], side: 'mine', filter: {}, n: 1, all: false })], { from: ['hand', GY], ...MAIN }),
    ...['normal', 'special'].map((how) => effect('When this card is Normal or Special Summoned, you can equip 1 Dragon monster from your Graveyard, except "Dragunity Arma Leyvaten", to this card.', [
      { do: 'equipTo', pick: pick(GY, 'mine', leyvaten, { target: true }), say: 'Equip 1 Dragon monster in your graveyard to this card' }], { trigger: 'summoned', how })),
    effect("When this card is sent to the Graveyard by your opponent's card effect, you can Special Summon 1 of the monsters that were equipped to it from the Graveyard.", [
      summon(pick(GY, 'either', M, { target: true, wornBySelf: true }), null, { say: 'Special Summon 1 of the monsters that were equipped to this card' })],
    { from: [GY], trigger: 'graveyard', fromField: true, cause: 'effect', byOpponent: true, hadEquips: true })]),
  'Great Dezard': some(['When this monster destroys the following number', 'Two: You can Special Summon 1 "Fushioh Richie"'], [
    effect('After this card destroyed 2 monsters by battle: During your Main Phase, you can Tribute this card to Special Summon 1 "Fushioh Richie" from your hand or Deck.', [
      move({ self: true, from: ['monsters'], side: 'mine', filter: {}, n: 1, all: false }, GY, { cost: true, tribute: true, say: 'Tribute this card' }),
      summon(pick(['hand', 'deck'], 'mine', { ...M, names: ['Fushioh Richie'] }), null, { say: 'Special Summon 1 "Fushioh Richie" from your hand or Deck' })], { ...MAIN, ownNeeds: { dezardKills: 2 } })]),
  'Prevention Star': some(['Equip only to a monster you control, if it was changed', "Select 1 monster your opponent controls", 'That monster cannot attack or change', 'When the equipped monster is destroyed'], [
    spell('Equip only to a monster you control that was changed from face-up Attack Position to face-up Defense Position this turn. Select 1 monster your opponent controls: it cannot attack or change its battle position.', [
      { do: 'equipSelf', pick: pick('monsters', 'mine', UP, { turnedDefense: true }), say: 'Equip this card to a monster you control that was changed to Defense Position this turn' },
      { do: 'noAttackWhile', apart: true, pick: pick('monsters', 'theirs', M), say: "Select 1 monster your opponent controls: it can't attack or change its battle position" }]),
    spell('When the equipped monster is destroyed and this card is sent to the Graveyard, banish the selected monster.', [
      move(pick('monsters', 'either', M, { heldBySelf: true }), 'banished', { say: 'Banish the monster this card was holding' })],
    { from: [GY], whenText: 'when this card is sent to the Graveyard because the equipped monster was destroyed' })]),
  'Orea, the Sylvan High Arbiter': some(['Once per turn: You can send 1 Plant', 'Once per turn: You can detach 1 Xyz Material', 'Also, place the other cards on the bottom'], [
    effect('Once per turn: You can send 1 Plant monster from your hand or face-up field to the Graveyard; look at as many cards on top of your Deck as its Level, then put them back in any order.', [
      move(pick(['hand', 'monsters'], 'mine', { ...M, race: 'Plant', faceUp: true }), GY, { cost: true, say: 'Send 1 Plant monster from your hand or face-up field to the graveyard' }),
      { do: 'orderTop', n: 1, ofLevel: true, say: 'Look at as many cards on top of your Deck as its Level, then put them back in any order' }], { ...once(0), ...MAIN }),
    effect('Once per turn: You can detach 1 material; choose a number from 1 to 3, excavate that many cards, send any Plant monsters to the Graveyard and the rest to the bottom of the Deck, then return up to that many cards on the field to the hand, except this card.', [
      detach(), { do: 'excavateTop', n: 3, chooseN: true, tally: true, takeAll: true, filter: { ...M, race: 'Plant' }, to: GY, rest: 'bottom', say: 'Excavate 1 to 3 cards: Plant monsters go to the graveyard, the rest to the bottom of your Deck' },
      move(pick(['monsters', 'spelltraps'], 'either', { kind: 'card' }, { n: MOVED_N, upTo: true, notSelf: true }), 'hand', { ifDone: true, say: 'Return up to that many cards on the field to the hand' })], { ...once(1), ...MAIN })]),
};
