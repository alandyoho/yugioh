// Cards that had one sentence left, on steps and rules the app already has.
import { SELF, pick, target, move, summon, stats, lp, effect, battled, once, some } from './kit.js';

const M = { kind: 'monster' };
const UP = { kind: 'monster', faceUp: true };
const CARD = { kind: 'card' };
const GY = 'graveyard';
const cost = { cost: true };
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const theirEnd = { trigger: 'phase', phase: 'end', turn: 'theirs', choice: 'gemini' };

export default {
  'Meklord Army of Wisel': some('Once per turn, when another "Meklord" monster you control declares an attack', [
    effect('Once per turn, when another "Meklord" monster you control declares an attack on a Defense Position monster your opponent controls: You can activate this effect; that monster inflicts piercing battle damage.', [
      { do: 'mark', pick: battled(), set: { pierceTurn: 'turn' }, say: 'It inflicts piercing battle damage' }], { whenText: 'when another "Meklord" monster you control declares an attack on a Defense Position monster', ...once(1) })]),
  'Gemini Summoner': some("Once per turn, during your opponent's End Phase", [
    effect("Once per turn, during your opponent's End Phase: You can pay 500 LP; Normal Summon/Set 1 Gemini monster from your hand.", [
      lp('me', -500, cost), { do: 'tributeNow', normal: true, setToo: true, filter: { ...M, sub: 'Gemini' }, say: 'Normal Summon or Set 1 Gemini monster from your hand' }], { ...theirEnd, ...once(1), boardNeeds: [{ pile: 'hand', min: 1, filter: { ...M, sub: 'Gemini' } }] }),
    effect("Once per turn, during your opponent's End Phase: You can pay 500 LP; Normal Summon 1 face-up Gemini monster you control.", [
      lp('me', -500, cost), { do: 'mark', pick: pick('monsters', 'mine', { ...UP, sub: 'Gemini' }), set: { geminiActive: true }, say: 'Normal Summon 1 face-up Gemini monster you control: it gains its effects' }], { ...theirEnd, ...once(1), boardNeeds: [{ side: 'mine', min: 1, filter: { ...UP, sub: 'Gemini' } }] })]),
  'Yellow-Bellied Oni': some('Once per turn: You can detach 1 Xyz Material from a monster you control', [
    effect('Once per turn: You can detach 1 Xyz Material from a monster you control, then target 1 face-up Xyz Monster on the field; reduce its Rank by 1, and if you do, it loses 300 ATK.', [
      { do: 'detach', n: 1, from: 'field', cost: true }, { do: 'level', pick: target('either', { frame: 'xyz' }), by: -1, say: 'Reduce the Rank of 1 face-up Xyz Monster by 1' },
      stats(pick('monsters', 'either', { ...UP, frame: 'xyz' }), -300, 0, null, { sameTarget: true, ifDone: true })], { ...once(1), ...MAIN })]),
  'D - Formation': some('When you Normal or Special Summon a monster during your Main Phase', [
    effect('When you Normal or Special Summon a monster during your Main Phase: You can send this card with 2 or more D Counters to the Graveyard; add up to 2 cards from your Deck and/or Graveyard to your hand, with the same name as that monster.', [
      { do: 'choose', pick: battled() }, move(SELF, GY, { cost: true, keepMoved: true }), move(pick(['deck', GY], 'mine', M, { n: 2, upTo: true, nameOfLast: true }), 'hand')],
    { from: ['spelltraps'], trigger: 'otherSummoned', watched: { side: 'mine', how: ['normal', 'special'], filter: M }, ...MAIN, ownNeeds: { counters: 2 } })]),
  'Luminous Dragon Ritual': some('You can banish this card from your Graveyard; banish monsters', [
    effect('You can banish this card from your Graveyard; banish monsters from your Graveyard whose total Levels equal exactly 4, and Special Summon 1 "Paladin of Photon Dragon" from your hand after that.', [
      move({ ...SELF, from: [GY] }, 'banished', cost), move(pick(GY, 'mine', { ...M, levelMin: 1, levelMax: 4 }, { n: 4, upTo: true, exactTotalLevel: 4 }), 'banished', { say: 'Banish monsters whose total Levels equal exactly 4' }),
      summon(pick('hand', 'mine', { ...M, names: ['Paladin of Photon Dragon'] }), null, { ifDone: true })], { from: [GY], ...MAIN })]),
  'Greed Quasar': some("This monster's Level is increased by the Level of monsters it destroys by battle", [
    effect("When this card destroys a monster by battle: Its Level is increased by that monster's Level.", [
      { do: 'level', pick: SELF, by: 1, levelOfLast: true, killed: true, say: "Increase this card's Level by the destroyed monster's Level" }], { trigger: 'battleKill', noResponse: true })]),
  'Evigishki Gustkraken': some('When this card is Ritual Summoned: Look at up to 2 random cards', [
    effect("When this card is Ritual Summoned: Look at up to 2 random cards in your opponent's hand, then shuffle 1 of them into the Deck.", [
      { do: 'choose', reveal: true, pick: pick('hand', 'theirs', CARD, { n: 2, upTo: true, random: true }), say: "Look at up to 2 random cards in your opponent's hand" },
      move(pick('hand', 'theirs', CARD, { amongLast: true, look: true }), 'deck')], { trigger: 'summoned', how: 'ritual' })]),
  'Vylon Sphere': some('You can send this Equip Card to the Graveyard to target 1 Equip Spell Card', [
    effect('You can send this Equip Card to the Graveyard to target 1 Equip Spell Card in your Graveyard; equip that target to the monster this card was equipped to.', [
      move(SELF, GY, cost), { do: 'equipHere', host: true, pick: pick(GY, 'mine', { kind: 'spell', sub: 'Equip' }, { target: true }), say: 'Equip 1 Equip Spell in your graveyard to that monster' }], { from: ['spelltraps'], ...MAIN, ownNeeds: { equipped: true } })]),
};
