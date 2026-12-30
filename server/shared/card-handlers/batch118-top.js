// Cards the reader can't work out from their text (round 65).
import { SELF, all, effect, move, once, pick, some, spell, stats, summon, target } from './kit.js';

const GY = 'graveyard', M = { kind: 'monster' }, UP = { kind: 'monster', faceUp: true };
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };

export default {
  'Morphtronic Magnen Bar': some(['While in Attack Position: Once per turn, if you control exactly 2', 'The other two monsters cannot attack'], [
    effect('While in Attack Position: Once per turn, if you control exactly 2 other face-up Attack Position monsters, this card gains their combined ATK until the End Phase, but they cannot attack this turn.', [
      stats('self', 0, 0, 'turn', { sumMyOthers: true, say: "This card gains your other two monsters' combined ATK until the End Phase" }),
      { do: 'noAttackTurn', pick: all('monsters', 'mine', UP, { notSelf: true }), say: 'Your other two monsters cannot attack this turn' }], { ...once(), ...MAIN, ownNeeds: { faceUpAttack: true }, boardNeeds: [{ othersInAttack: 2 }] })]),
  "Cosmic Horror Gangi'el": some('Once per turn, you can place 1 A-Counter', [
    effect("Once per turn, you can place 1 A-Counter on a monster your opponent controls.", [{ do: 'counter', n: 1, kind: 'A', pick: pick('monsters', 'theirs', UP) }], { ...once(), ...MAIN })]),
  'Stardust Phantom': some(["When this card you control is destroyed by your opponent's card", 'You can banish this card in the Graveyard', 'Once per turn, that Synchro Monster cannot be destroyed by battle'], [
    effect("When this card you control is destroyed by your opponent's card and sent to your Graveyard, you can Special Summon 1 \"Stardust Dragon\" from your Graveyard in Defense Position.", [
      summon(pick(GY, 'mine', { ...M, names: ['Stardust Dragon'] }, { target: true }), 'defense')], { from: [GY], trigger: 'graveyard', fromField: true, destroyed: true, byOpponent: true }),
    effect('You can banish this card from your Graveyard to select 1 face-up Dragon Synchro Monster you control. Once per turn it is not destroyed by battle, but it loses 800 ATK and DEF each time.', [
      move({ ...SELF, from: [GY] }, 'banished', { cost: true }),
      { do: 'mark', pick: target('mine', { race: 'Dragon', frame: 'synchro' }), set: { phantomed: true }, say: "Once per turn, it isn't destroyed by battle, but loses 800 ATK and DEF each time" }], { from: [GY], ...MAIN })]),
  'Brutal Potion': some('This card becomes an Equip Card, and equips to 1 monster', [
    spell('This card becomes an Equip Card, and equips to 1 monster you control.', [{ do: 'equipSelf', pick: pick('monsters', 'mine', UP), say: 'Equip this card to 1 monster you control' }])]),
  'The Tyrant Neptune': some(['This card gains the total original ATK and DEF', 'When this card is Tribute Summoned: Target 1 Effect Monster'], [
    effect("When this card is Tribute Summoned: It gains the Tributed monsters' original ATK and DEF, and the name and effects of 1 Effect Monster Tributed for it.", [
      stats('self', 0, 0, null, { sumTributed: true, withDef: true, set: { atk: 0 }, say: 'Its ATK and DEF become the combined original ATK and DEF of the monsters Tributed for it' }),
      { do: 'copyCard', stays: true, pick: pick(GY, 'mine', { ...M, frame: 'effect' }, { target: true, tributedForSelf: true }), say: 'This card has the name and effects of 1 Effect Monster Tributed for it' }], { trigger: 'summoned', how: 'tribute' })]),
};
