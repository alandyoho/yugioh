// Monsters fed by what they hold or what was sent for them, and cards that end the duel.
import { SELF, pick, target, all, battled, move, summon, destroy, stats, effect, spell, some, once, MANY } from './kit.js';

const M = { kind: 'monster' };
const UP = { kind: 'monster', faceUp: true };
const CARD = { kind: 'card' };
const GY = 'graveyard';
const cost = { cost: true };
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const fromHand = { from: ['hand'], ...MAIN };
const inHand = { ...SELF, from: ['hand'] };
const noNormal = (turns) => ({ do: 'turnLock', kind: 'noNormalSummon', ...(turns ? { turns } : {}), say: "You can't Normal Summon or Set" });

// "At the end of the Damage Step, if this card battled": as the other B.E.S. ships (batch60-top.js).
const fought = { whenText: 'if this card has finished attacking or being attacked', noResponse: true };

export default {
  'The Atmosphere': some('You can Special Summon this card', [
    effect('Special Summon this card (from your hand) by banishing 2 monsters you control and 1 monster from your Graveyard.', [
      move(pick('monsters', 'mine', M, { n: 2 }), 'banished', cost), move(pick(GY, 'mine', M), 'banished', cost), summon(inHand)], fromHand)]),
  'Meklord Emperor Granel': some('You can target 1 of these equipped monsters', [
    effect('You can target 1 of the monsters equipped to this card; Special Summon that target to your side of the field in Defense Position.', [
      summon(pick('spelltraps', 'mine', { ...CARD, markedAs: 'equipMonster', equippedToSelf: true }, { target: true }), 'defense')], MAIN)]),
  Starduston: { effects: [effect('Special Summon this card (from your hand) by sending any number of "Duston" monsters you control to the Graveyard. Its ATK and DEF become that number x 1000.', [
    move(pick('monsters', 'mine', { ...M, named: 'Duston' }, { n: MANY, upTo: true }), GY, cost), summon(inHand, null, { keepMoved: true }), stats('self', 1000, 1000, null, { perMoved: true, keepMoved: true })], fromHand)] },
  'B.E.S. Covered Core': some(['When this card is Normal Summoned: Put 2 counters', 'If this card attacks or is attacked, at the end of the Damage Step', 'If you call it wrong, remove 1 counter', 'If this card battles without a counter'], [
    effect('When this card is Normal Summoned: Put 2 counters on it.', [{ do: 'counter', pick: SELF, n: 2 }], { trigger: 'summoned', how: 'normal', noResponse: true }),
    effect('At the end of the Damage Step, if this card attacked or was attacked: Toss a coin and call it. If you call it wrong, remove 1 counter.', [
      { do: 'coin', times: 1, atLeast: 1, wrong: true }, { do: 'uncounter', n: 1, coinWrong: true }], { ...fought, ownNeeds: { holdsCounter: true } }),
    effect('At the end of the Damage Step, if this card battled without a counter: Destroy it.', [destroy(SELF)], { ...fought, ownNeeds: { holdsCounter: false } })]),
  'Vylon Omega': some('When this card is Synchro Summoned', [
    effect('When this card is Synchro Summoned: Destroy all face-up monsters that were Normal Summoned/Set.', [destroy(all('monsters', 'either', { ...UP, normalSummoned: true }))], { trigger: 'summoned', how: 'synchro' })]),
  'Alien Overlord': some('You can remove 2 A-Counters from anywhere', [
    effect('You can remove 2 A-Counters from anywhere on the field to Special Summon this card from your hand.', [
      { do: 'uncounter', n: 2, from: 'any', kind: 'A-Counter', cost: true }, summon(inHand)], fromHand)]),
  'Mini-Guts': { effects: [spell("Tribute 1 monster, then target 1 face-up monster your opponent controls; its ATK becomes 0 until the End Phase.", [
    move(pick('monsters', 'mine', M), GY, { cost: true, tribute: true }), stats(target('theirs', UP), 0, 0, 'turn', { set: { atk: 0 } }),
    { do: 'mark', pick: target('theirs', UP), sameTarget: true, set: { gutsTurn: 'turn' }, say: 'If it is destroyed by battle this turn, your opponent takes its original ATK as damage' }])] },
  'Playful Possum': { effects: [
    effect('During your Main Phase, if your opponent controls a monster with a higher ATK than this card: You can destroy this face-up card on the field.', [destroy(SELF, { sentMark: 'possum' })], { ...MAIN, boardNeeds: [{ foeAboveSelf: true }] }),
    effect('During your Standby Phase, if this card was destroyed by this effect: You can Special Summon this card from the Graveyard.', [summon({ ...SELF, from: [GY] })], { from: [GY], trigger: 'phase', phase: 'standby', turn: 'mine', marked: 'possum' })] },
  'Bubble Bringer': some(['During your turn: You can send this face-up card', 'Their effects are negated'], [
    effect('During your turn: You can send this face-up card from the field to the Graveyard to target 2 Level 3 or lower WATER monsters with the same name in your Graveyard; Special Summon those targets, with their effects negated.', [
      move({ ...SELF, from: ['spelltraps'] }, GY, cost), summon(pick(GY, 'mine', { ...M, attribute: 'WATER', levelMin: 1, levelMax: 3 }, { n: 2, sameName: true, target: true }), null, { negateSummoned: true })], { from: ['spelltraps'], timing: { turn: 'mine' } })]),
  Skelesaurus: some('When this card destroys an opponent', [
    effect("When this card destroys an opponent's monster by battle and sends it to the Graveyard: You can Special Summon that monster to your field in Defense Position, and if you do, it becomes Zombie-Type.", [
      summon(battled(M, { from: [GY] }), 'defense', { markOnSummon: { kindNow: { race: 'Zombie' } } })], { trigger: 'battleKill' })]),
  'Jackpot 7': { effects: [
    spell('Shuffle this card from the field into the Deck.', [move({ ...SELF, from: ['spelltraps'] }, 'deck')]),
    effect("When this card in your possession is sent to your Graveyard by an opponent's card effect: Banish this card.", [move({ ...SELF, from: [GY] }, 'banished', { sentMark: 'jackpot' })], { from: [GY], trigger: 'graveyard', byOpponent: true, noResponse: true })] },
  'Spell Gear': { effects: [spell('Send 3 "Ancient Gear" cards you control to the Graveyard. You can Special Summon up to 1 "Ancient Gear Golem" from your hand and 1 from your Deck, ignoring the Summoning conditions. Then, destroy all monsters you control except "Ancient Gear Golems". You cannot Normal Summon or Set until the end of your next turn.', [
    move(pick(['monsters', 'spelltraps'], 'mine', { ...CARD, named: 'Ancient Gear', faceUp: true }, { n: 3 }), GY, cost),
    summon(pick('hand', 'mine', { ...M, names: ['Ancient Gear Golem'] }), null, { optional: true }), summon(pick('deck', 'mine', { ...M, names: ['Ancient Gear Golem'] }), null, { optional: true }),
    destroy(all('monsters', 'mine', { ...M, notNames: ['Ancient Gear Golem'] })), noNormal(), noNormal(['myNext'])])] },
  'Miracle Fertilizer': some(['Once per turn: You can target 1 Plant monster', 'You cannot Normal Summon/Set during the turn'], [
    effect('Once per turn: You can target 1 Plant monster in your GY; Special Summon that target. You cannot Normal Summon/Set this turn.', [
      summon(pick(GY, 'mine', { ...M, race: 'Plant' }, { target: true }), null, { markOnSummon: { grownBy: 'self' } }), noNormal()], { from: ['spelltraps'], ...MAIN, ...once() })]),
};
