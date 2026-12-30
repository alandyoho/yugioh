// Cards the reader can't work out from their text (round 63).
import { effect, once, some, spell } from './kit.js';

const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };

export default {
  Scanner: some(['Once per turn, you can select 1 of your', "Until the End Phase, this card's name", 'If this card is removed from the field while'], [effect("Once per turn: Target 1 of your opponent's banished monsters; until the End Phase, this card has that monster's name, Attribute, Level, ATK and DEF, and is banished if it leaves the field.", [
    { do: 'copyCard', stats: true, pick: { from: ['banished'], side: 'theirs', filter: { kind: 'monster' }, n: 1, all: false, upTo: false }, say: "This card has that monster's name, Attribute, Level, ATK and DEF until the End Phase" }], { ...once(), ...MAIN })]),
  "Nature's Reflection": some('During this turn, any effect activated by', [spell('During this turn, any effect activated by your opponent that would inflict damage to you inflicts it to them instead.', [
    { do: 'turnLock', kind: 'damageTurned', say: "Your opponent takes the damage their effects would do to you this turn" }])]),
};
