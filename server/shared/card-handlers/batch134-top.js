// Cards the reader can't work out from their text (round 82).
import { effect, move, once, pick, some, spell, stats, target } from './kit.js';

const M = { kind: 'monster' }, GY = 'graveyard';
const same = pick('monsters', 'theirs', M);

export default {
  'Number 8: Heraldic King Genom-Heritage': some(['Once per turn: You can target 1 face-up Xyz Monster', 'These changes last until the End Phase'], [
    effect("Once per turn: You can target 1 face-up Xyz Monster your opponent controls; this card's name and original ATK become that monster's name and current ATK, and this card's effect becomes that monster's original effect, then that monster's ATK becomes 0 and its effects are negated. These changes last until the End Phase.", [
      { do: 'choose', pick: target('theirs', { frame: 'xyz' }) },
      stats('self', 0, 0, 'turn', { equal: { of: 'last', stats: ['atk'], from: ['atk'], original: false, half: false, sign: 1, set: true }, say: "This card's ATK becomes that monster's current ATK until the End Phase" }),
      { do: 'copyCard', pick: same, sameTarget: true, say: "This card has that monster's name and effect until the End Phase" },
      { do: 'stats', pick: same, sameTarget: true, set: { atk: 0 }, until: 'turn', say: "That monster's ATK becomes 0 until the End Phase" },
      { do: 'negate', pick: same, sameTarget: true, untilEndOfTurn: true, say: 'Its effects are negated until the End Phase' }], { ...once(), timing: { turn: 'mine', phases: ['main1', 'main2'] } })]),
  'Disciple of the Forbidden Spell': some(['When this card is Summoned: Declare different Monster Card Attributes', 'When this card is Summoned, declare different'], [
    effect('When this card is Summoned, declare different Monster Card Attributes equal to the number of "Disciple of the Forbidden Spell"(s) in your Graveyard.', [
      { do: 'declare', what: 'attribute', perOwnGrave: 'Disciple of the Forbidden Spell', say: 'Declare 1 Attribute for each "Disciple of the Forbidden Spell" in your graveyard' },
      { do: 'mark', self: true, set: { forbidden: 'declared' }, say: 'This card destroys monsters with a declared Attribute that it attacks' }], { trigger: 'summoned', how: 'any', boardNeeds: [{ side: 'mine', pile: GY, min: 1, filter: { ...M, names: ['Disciple of the Forbidden Spell'] } }] })]),
  'Cyber Shadow Gardna': some(["During your opponent's Main Phase: Special Summon this card"], [
    spell("During your opponent's Main Phase: Special Summon this card as an Effect Monster (Machine/EARTH/Level 4/ATK ?/DEF ?). (This card is also still a Trap.)", [
      { do: 'trapMonster', normal: false, defense: false, stats: { race: 'Machine', attribute: 'EARTH', level: 4, atk: 0, def: 0 }, say: 'Special Summon this card as an Effect Monster (Machine/EARTH/Level 4/ATK ?/DEF ?)' }],
    { timing: { turn: 'theirs', phases: ['main1', 'main2'] } })]),
  "Tyrant's Tantrum": some(['Activate by Tributing 2 monsters'], [
    spell('Activate by Tributing 2 monsters.', [move(pick('monsters', 'mine', M, { n: 2 }), GY, { cost: true, tribute: true, say: 'Tribute 2 monsters' })])]),
  'Escalation of the Monarchs': some(["Once per turn, during your opponent's Main Phase"], [
    spell("Once per turn, during your opponent's Main Phase or your opponent's Battle Phase, you can: Immediately after this effect resolves, Tribute Summon 1 monster.", [
      { do: 'tributeNow', say: 'Tribute Summon 1 monster' }], { ...once(), timing: { turn: 'theirs', phases: ['main1', 'main2', 'battle'] } })]),
};
