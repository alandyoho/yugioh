// Cards the reader can't work out from their text (round 66).
import { MANY, effect, move, once, pick, some, spell, summon } from './kit.js';

const GY = 'graveyard', M = { kind: 'monster' }, UP = { kind: 'monster', faceUp: true };
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
// 3 "Scrap" monsters: your opponent picks 1 for the field, and the rest are banished.
const scraps = (whose, more) => spell(`Select 3 "Scrap" monsters in your Graveyard. Your opponent picks 1; Special Summon it to ${whose} field, and banish the rest.`, [
  { do: 'choose', pick: pick(GY, 'mine', { ...M, named: 'Scrap' }, { n: 3, target: true }), say: 'Select 3 "Scrap" monsters in your graveyard' },
  { do: 'theirChoiceOf', pick: pick(GY, 'mine', M, { amongLast: true }), say: 'Your opponent picks 1 of them' },
  summon(pick(GY, 'mine', M, { amongLast: true }), null, { ...more, say: `Special Summon it to ${whose} field` }),
  move(pick(GY, 'mine', M, { all: true, offeredRest: true }), 'banished', { say: 'Banish the rest' })], { boardNeeds: [{ pile: GY, min: 3, filter: { ...M, named: 'Scrap' } }] });

export default {
  'Guts of Steel': some(['Select 3 "Scrap" monsters in your', 'Your opponent picks 1 of them'], [scraps('your', {}), scraps("your opponent's", { toTheirs: true })]),
  'Weights & Zenmaisures': some(['Target 2 face-up "Wind-Up" monsters you control', 'Then, if your opponent chose the monster with a lower Level'], [
    spell('Target 2 face-up "Wind-Up" monsters you control with different Levels; your opponent chooses 1, and the other one\'s Level becomes the same until the End Phase. If they chose the lower Level, draw 1 card.', [
      { do: 'choose', pick: pick('monsters', 'mine', { ...UP, named: 'Wind-Up', levelMin: 1, notFrame: 'xyz' }, { n: 2, target: true, differentLevels: true }), say: 'Choose 2 "Wind-Up" monsters with different Levels' },
      { do: 'theirChoiceOf', pick: pick('monsters', 'mine', UP, { amongLast: true }), say: 'Your opponent chooses 1 of them' },
      { do: 'level', pick: pick('monsters', 'mine', UP, { offeredRest: true }), levelOfLast: true, untilEndPhase: true, say: "The other monster's Level becomes the same until the End Phase" },
      { do: 'draw', n: 1, ifLowerChosen: true, say: 'If they chose the lower Level: draw 1 card' }])]),
  'Ancient Gear Factory': some('Reveal 1 Level 5 or higher "Ancient Gear" monster', [
    spell('Reveal 1 Level 5 or higher "Ancient Gear" monster in your hand, then banish "Ancient Gear" monsters from your Graveyard whose total Levels are double its Level; you can Normal Summon it this turn without Tributing.', [
      { do: 'choose', reveal: true, pick: pick('hand', 'mine', { ...M, named: 'Ancient Gear', levelMin: 5 }, { target: true }), say: 'Reveal 1 Level 5 or higher "Ancient Gear" monster in your hand' },
      move(pick(GY, 'mine', { ...M, named: 'Ancient Gear', levelMin: 1 }, { n: MANY, upTo: true, totalLevel: { of: 'last', times: 2 } }), 'banished', { say: 'Banish "Ancient Gear" monsters from your graveyard whose total Levels are double its Level' }),
      { do: 'mark', pick: pick('hand', 'mine', { ...M, named: 'Ancient Gear', levelMin: 5 }), sameTarget: true, set: { factoryTurn: 'turn' }, ifDone: true, say: 'It can be Normal Summoned this turn without Tributing' }])]),
  'Flint Lock': some(['Once per turn: You can target 1 "Flint"', 'During your Main Phase: You can target 1 "Flint" equipped'], [
    effect('Once per turn: You can target 1 "Flint" in the Spell & Trap Zone; equip it to this card.', [{ do: 'reequip', to: 'self', filter: { kind: 'spell', names: ['Flint'] }, say: 'Equip 1 "Flint" on the field to this card' }], { ...once(), ...MAIN }),
    effect('During your Main Phase: You can equip 1 "Flint" equipped to this card to another face-up monster.', [{ do: 'reequip', onSelf: true, filter: { kind: 'spell', names: ['Flint'] }, say: 'Equip this card\'s "Flint" to another monster' }], MAIN)]),
};
