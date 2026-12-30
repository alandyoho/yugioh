// Numbers declared before a toss or a roll, and cards tied to a monster they bring back.
import { pick, target, all, move, summon, lp, spell, some } from './kit.js';

const M = { kind: 'monster' };
const UP = { kind: 'monster', faceUp: true };
const GY = 'graveyard';
const number = (max, times, say) => ({ do: 'declare', what: 'number', max, times, say });
const die = { do: 'die', unless: [] };

export default {
  'Sixth Sense': some(['Declare 2 numbers', 'Otherwise, send'], [
    spell('Declare 2 numbers from 1 to 6, then roll a six-sided die: If the result is one of the numbers you declared, draw that many cards. Otherwise, send that many cards from the top of your Deck to the Graveyard.', [
      number(6, 2, 'Declare 2 numbers from 1 to 6'), die,
      { do: 'draw', n: 1, nRolled: true, saidRoll: true, say: 'If it is a declared number, draw that many cards' },
      { do: 'mill', n: 1, nRolled: true, saidRoll: false, say: 'If not, send that many cards from the top of your Deck to the graveyard' }])]),
  'BIG Win!?': some(['Declare a Level', 'If both are tails'], [
    spell('Declare a Level between 1 and 12; toss 2 coins, and if both are Heads, the Levels of all face-up monsters you control become the declared Level. If both are Tails, you lose Life Points equal to the declared Level x 500.', [
      number(12, 1, 'Declare a Level from 1 to 12'), { do: 'coin', times: 2, atLeast: 0, faces: true },
      { do: 'level', pick: all('monsters', 'mine', { ...UP, levelMin: 1, notFrame: 'xyz' }), set: 1, setSaid: true, ifRoll: [2], say: '2 Heads: the Levels of all your monsters become the declared Level' },
      lp('me', -500, { timesSaid: true, ifRoll: [0], say: '2 Tails: you lose the declared Level x 500 LP' })])]),
  'Level Conversion Lab': some('Select 1 monster in your hand', [
    spell('Reveal 1 monster in your hand, then roll a six-sided die. If the result is 1, send it to the Graveyard. If the result is 2 to 6, its Level becomes equal to the result until the end of this turn.', [
      { do: 'choose', pick: pick('hand', 'mine', { ...M, levelMin: 1 }), reveal: true }, die,
      move(pick('hand', 'mine', M, { amongLast: true }), GY, { ifRoll: [1], say: 'A roll of 1: send it to the graveyard' }),
      { do: 'level', pick: pick('hand', 'mine', M, { amongLast: true }), set: 1, nRolled: true, untilEndPhase: true, ifRoll: [2, 3, 4, 5, 6], say: 'A roll of 2 to 6: that becomes its Level this turn' }], { boardNeeds: [{ handMin: 1 }] })]),
  'Breakthrough!': some(['Select 1 "Six Samurai"', 'If the selected monster destroys'], [
    spell('Select 1 "Six Samurai" monster you control. If it destroys an opponent\'s monster by battle this turn, "Great Shogun Shien" and all "Six Samurai" monsters you control can attack your opponent directly this turn.', [
      { do: 'mark', pick: target('mine', { named: 'Six Samurai' }), set: { breakTurn: 'turn' }, say: 'If it destroys a monster by battle this turn, your "Six Samurai" monsters can attack directly' }])]),
  'Core Reinforcement': some(['Select and Special Summon', "When that monster is destroyed during your End Phase", 'When this card is removed', 'When that monster is destroyed, destroy'], [
    spell("Special Summon 1 \"Koa'ki Meiru\" monster from your Graveyard in Attack Position. When this card leaves the field, destroy that monster. When that monster is destroyed, destroy this card.", [
      summon(pick(GY, 'mine', { ...M, named: "Koa'ki Meiru" }, { target: true }), 'attack', { bond: true })])]),
};
