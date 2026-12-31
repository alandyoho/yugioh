// Cards the reader can't work out from their text (round 79).
import { MANY, effect, hard, once, pick, some, spell, target } from './kit.js';

const M = { kind: 'monster' }, GY = 'graveyard', XYZ = { ...M, frame: 'xyz' }, MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const grave = (side, more) => pick(GY, side, XYZ, { target: true, ...more });

export default {
  'Destiny HERO - Diamond Dude': some(['Once per turn: You can excavate the top card of your Deck', 'During the Main Phase of your next turn'], [
    effect("Once per turn: You can excavate the top card of your Deck, and if it is a Normal Spell, send it to the GY, otherwise place it on the bottom of your Deck. During the Main Phase of your next turn, you can activate the effect of that Spell in your GY.", [
      { do: 'excavateTop', n: 1, filter: { kind: 'spell', sub: 'Normal' }, takeAll: true, to: GY, rest: 'bottom', dude: true, say: 'Excavate the top card of your Deck: a Normal Spell goes to the graveyard, and you can use its effect in your next Main Phase; anything else goes to the bottom of your Deck' }], { ...once(), ...MAIN })]),
  'Equip Shot': some(['Activate only during the Battle Phase', 'Select 1 Equip Card equipped to a face-up Attack Position monster', 'Equip that monster with the selected Equip Card', 'Then, conduct battle between'], [
    spell('Activate only during the Battle Phase. Select 1 Equip Card equipped to a face-up Attack Position monster you control, and select 1 face-up Attack Position monster your opponent controls. Equip that monster with the selected Equip Card, then conduct battle between your previously equipped monster and the selected monster.', [
      { do: 'equipShot', say: "Move 1 Equip Card from your Attack Position monster to 1 of your opponent's, then those 2 monsters battle" }],
    { timing: { turn: null, phases: ['battle'] }, boardNeeds: [{ side: 'theirs', row: 'm1', min: 1, filter: { ...M, faceUp: true, attackPosition: true } }, { side: 'mine', row: 'm1', min: 1, filter: { ...M, faceUp: true, attackPosition: true } }] })]),
  Bujintervention: some(['Target 1 "Bujin" monster on the field', 'Each time it destroys a monster by battle'], [
    spell('Target 1 "Bujin" monster on the field; apply this effect to it for the rest of this turn. Each time it destroys a monster by battle whose current ATK is greater than or equal to the targeted monster\'s original ATK, and sends it to the Graveyard: Banish the destroyed monster, and banish all monsters with the same name from your opponent\'s hand, Main Deck, Extra Deck, and Graveyard.', [
      { do: 'mark', pick: target('either', { ...M, named: 'Bujin' }), set: { bujinTurn: 'turn' }, say: 'Target 1 "Bujin" monster: this turn, a monster with at least its original ATK that it destroys by battle is banished, with every copy your opponent has' }])]),
  'Rank-Up-Magic Admiration of the Thousands': some(['Target 1 or more Xyz Monsters in each Graveyard', 'You cannot Special Summon other monsters'], [
    spell('Target 1 or more Xyz Monsters in each Graveyard, all of the same Rank; Special Summon from your Extra Deck, 1 "Number C" or "CXyz" monster that is 1 Rank higher than those monsters, and attach those monsters to it as Xyz Materials. You cannot Special Summon other monsters during the turn you activate this card.', [
      { do: 'choose', pick: grave('mine'), say: 'Target 1 Xyz Monster in your graveyard' },
      { do: 'choose', addPicks: true, pick: grave('theirs', { sameRankAsLast: true }), say: "Target 1 Xyz Monster with the same Rank in your opponent's graveyard" },
      { do: 'choose', addPicks: true, optional: true, pick: grave('either', { sameRankAsLast: true, notLast: true, n: MANY, upTo: true }), say: 'Target more Xyz Monsters with that Rank' },
      { do: 'move', to: 'field', rankUp: { by: 1, fromGrave: true }, pick: pick('extraDeck', 'mine', { ...XYZ, anyOf: [{ named: 'Number C' }, { named: 'CXyz' }] }), say: 'Special Summon 1 "Number C" or "CXyz" monster 1 Rank higher, with the targets as its materials' },
      { do: 'turnLock', kind: 'noSpecialSummon', say: "You can't Special Summon other monsters this turn" }],
    { ...hard(), boardNeeds: [{ side: 'mine', pile: GY, min: 1, filter: XYZ }, { side: 'theirs', pile: GY, min: 1, filter: XYZ }] })]),
};
