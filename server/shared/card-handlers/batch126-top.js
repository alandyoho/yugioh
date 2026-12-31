// Cards the reader can't work out from their text (round 73).
import { battled, effect, move, pick, some, spell, stats, summon, target } from './kit.js';

const M = { kind: 'monster' }, UP = { kind: 'monster', faceUp: true }, CARD = { kind: 'card' };

export default {
  'Magical Arm Shield': some(['When your opponent declares an attack while you control a monster'], [
    spell('When your opponent declares an attack while you control a monster: Target 1 face-up monster your opponent controls, except the attacking monster; take control of it until the end of the Battle Phase, and it is attacked instead.', [
      { do: 'tradeAttack', how: 'take', control: true, pick: target('theirs'), say: 'Take control of 1 other face-up monster until the end of the Battle Phase; it is attacked instead' }],
    { whenText: "when an opponent's monster declares an attack", boardNeeds: [{ side: 'mine', row: 'm1', min: 1, filter: M }, { side: 'theirs', row: 'm1', min: 2, filter: UP }] })]),
  'Mirror Gate': some(["When an opponent's monster declares an attack targeting a face-up", 'Control of both monsters switches back'], [
    spell("When an opponent's monster declares an attack targeting a face-up \"Elemental HERO\" monster you control: Switch control of the two battling monsters until the End Phase, then calculate damage.", [
      { do: 'tradeAttack', how: 'swap', say: 'Switch control of the two battling monsters until the End Phase' }],
    { whenText: 'when an opponent\'s monster declares an attack on a face-up "Elemental HERO" monster you control' })]),
  'Reanimation Wave': some(["When your opponent's monster declares a direct attack: Select 1 Synchro", 'The Battle Damage you take from that attack is halved', 'At the end of the Damage Step'], [
    spell("When your opponent's monster declares a direct attack: Select 1 Synchro Monster in your Graveyard with a Level less than or equal to the attacking monster's. Halve the battle damage, then Special Summon it at the end of the Damage Step.", [
      { do: 'choose', pick: pick('graveyard', 'mine', { ...M, frame: 'synchro' }, { target: true, levelUpToBattled: true }), say: 'Select 1 Synchro Monster in your graveyard, up to the attacking monster\'s Level' },
      { do: 'battleMod', mod: 'half', revives: true, say: 'The battle damage you take from that attack is halved, and the selected monster is Special Summoned after it' }],
    { whenText: "when your opponent's monster declares a direct attack", boardNeeds: [{ side: 'mine', pile: 'graveyard', min: 1, filter: { ...M, frame: 'synchro' } }] })]),
  'Attack of the Cornered Rat': some(['If a Level 3 or lower Normal Monster you control battles', "The ATK of the opponent's monster is reduced"], [
    spell("If a Level 3 or lower Normal Monster you control battles, during the Damage Step: Pay LP in multiples of 100, up to the opponent's monster's ATK; that monster loses that much ATK until the End Phase.", [
      { do: 'payMultiple', unit: 100, mostAtk: true, say: 'Pay LP in multiples of 100' }, stats(battled(UP), -1, 0, 'turn', { ofPaid: true })],
    { trigger: 'damageCalc', dcZones: ['spelltraps'], dcMatch: { ...M, frame: 'normal', levelMax: 3 } })]),
  'Formation Union': some(['● Equip 1 Union Monster', '● Unequip 1 of your equipped Union'].flatMap((s) => [s, s.slice(2)]), [
    spell('Equip 1 Union Monster you control to an appropriate monster you control.', [
      { do: 'choose', pick: pick('monsters', 'mine', UP, { hasUnion: 'field' }), cost: true, say: 'Choose the monster a Union Monster will be equipped to' },
      { do: 'equipTo', onLast: true, union: true, pick: pick('monsters', 'mine', UP, { unionFits: 'field' }), say: 'Equip 1 of your Union Monsters to it' }], { choice: 'Equip or unequip a Union Monster' }),
    spell('Unequip 1 of your equipped Union Monsters and Special Summon it in Attack Position.', [
      { do: 'unionUnequip', cost: true, pick: pick('spelltraps', 'mine', CARD, { unionWorn: true }), say: 'Unequip 1 of your Union Monsters and Special Summon it in Attack Position' }], { choice: 'Equip or unequip a Union Monster' })]),
  'Combination Attack': some(['During a Battle Phase, you can use this effect on 1 monster', 'Change the Union Monster back', 'Also, the monster that was equipped'], [
    spell('During the Battle Phase, choose 1 monster that has attacked this turn and is equipped with a Union Monster: Unequip and Special Summon the Union Monster; the monster it was equipped to can attack again this turn.', [
      { do: 'attackTwice', cost: true, pick: pick('monsters', 'mine', { ...UP, attackedTurn: true }, { wearsUnion: true }), say: 'Choose a monster that attacked and is equipped with a Union Monster: it can attack again this turn' },
      { do: 'unionUnequip', eitherPosition: true, pick: pick('spelltraps', 'mine', { ...CARD, equippedToLast: true }, { unionWorn: true }), say: 'Unequip its Union Monster and Special Summon it' }],
    { timing: { turn: 'mine', phases: ['battle'] } })]),
  'Vylon Element': some(['When any face-up "Vylon" Equip Card', 'They cannot be used as Synchro Material'], [
    effect('When any face-up "Vylon" Equip Card(s) you control are destroyed (except during the Damage Step): You can Special Summon up to that many "Vylon" Tuner monsters from your Deck. They can only be Synchro Materials for a "Vylon" monster.', [
      summon(pick('deck', 'mine', { ...M, named: 'Vylon', frame: 'tuner' }, { nGained: true, upTo: true }), null, { markOnSummon: { onlySynchroNamed: 'Vylon' }, say: 'Special Summon "Vylon" Tuners from your Deck, up to the number of Equip Cards destroyed' })],
    { from: ['spelltraps'], whenText: 'when a face-up "Vylon" Equip Card you control is destroyed, except during the Damage Step' })]),
};
