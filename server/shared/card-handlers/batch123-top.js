// Cards the reader can't work out from their text (round 70).
import { DECLARED, SELF, all, detach, destroy, effect, move, pick, some, spell, stats, summon, target } from './kit.js';

const GY = 'graveyard', M = { kind: 'monster' }, UP = { kind: 'monster', faceUp: true };
const SHAMOJI = 'You can detach 1 Xyz Material from this card, then activate 1 of these effects;';
const VIPER = all('monsters', 'mine', { ...UP, markedAs: 'capsuled' });
const cost = { cost: true };

export default {
  'Number 63: Shamoji Soldier': some(["At the start of your opponent's next Standby Phase, each player draws"], [
    effect(`${SHAMOJI} At the start of your opponent's next Standby Phase, each player draws 1 card.`, [detach(1),
      { do: 'later', kind: 'drawEach', self: true, at: 'standby', whose: 'theirs', say: "At the start of your opponent's next Standby Phase, each player draws 1 card" }], { choice: SHAMOJI })]),
  'Power Capsule': some(['Select 1 face-up "Victory Viper XX03"', 'Select 1 effect of "Victory Viper XX03"'], [
    spell('Select 1 face-up "Victory Viper XX03" you control. Apply 1 effect of "Victory Viper XX03".', [
      { do: 'mark', pick: pick('monsters', 'mine', { ...UP, names: ['Victory Viper XX03'] }, { target: true }), set: { capsuled: true }, say: 'Select 1 face-up "Victory Viper XX03" you control' },
      { do: 'iChoose', say: 'Apply 1 effect of "Victory Viper XX03"', options: ['It gains 400 ATK', 'Destroy 1 face-up Spell or Trap on the field', 'Special Summon 1 "Option Token"'], steps: [
        [stats(VIPER, 400, 0, null, { say: 'It gains 400 ATK' })],
        [destroy(pick('spelltraps', 'either', { kind: 'spelltrap', faceUp: true }, { target: true, notSelf: true }))],
        [{ do: 'token', n: 1, side: 'mine', position: null, optionOfMarked: 'capsuled', token: { name: 'Option Token', race: 'Machine', attribute: 'LIGHT', level: 4, atk: 0, def: 0 } }]] },
      { do: 'mark', pick: VIPER, set: { capsuled: null }, say: 'Its effect was applied' }], { boardNeeds: [{ faceUpMine: { names: ['Victory Viper XX03'] } }] })]),
  Tualatin: some(["If it is your opponent's Battle Phase", 'If Summoned this way: Choose an Attribute', 'Your opponent cannot Normal or Special Summon'], [
    effect("If all monsters you controlled at the start of your opponent's Battle Phase (min. 2) have been destroyed by battle: Special Summon this card from your hand, then choose an Attribute and destroy all face-up monsters with it.", [
      summon({ ...SELF, from: ['self'] }), { do: 'declare', what: 'attribute', any: true },
      { do: 'mark', self: true, set: { barsKind: 'declared' }, say: "Your opponent can't Summon monsters with that Attribute" },
      destroy(all('monsters', 'either', { ...UP, attribute: DECLARED }), { say: 'Destroy all face-up monsters with that Attribute' })],
    { from: ['hand'], whenText: "if it is your opponent's Battle Phase, a monster you controlled at the start of this Battle Phase was just destroyed, and all monsters you controlled at the start of this Battle Phase have now been destroyed by battle and sent to the GY" })]),
  'Seismic Shockwave': some(['Destroy this card during your 3rd Standby Phase', 'Activate this card when a face-up Dinosaur-Type', 'Those Zones cannot be used', 'If this card destroys itself'], [
    spell("When a face-up Dinosaur-Type monster you control is destroyed and sent to the Graveyard: Choose 3 of your opponent's unused Spell & Trap Zones. Those Zones cannot be used.", [
      { do: 'blockZones', n: 3, side: 'theirs', rows: ['st'], until: 'source', say: "Choose 3 of your opponent's unused Spell & Trap Zones that can't be used" },
      { do: 'later', kind: 'destroy', self: true, at: 'standby', whose: 'mine', nth: 3, say: 'Destroy this card during your 3rd Standby Phase after activation' }],
    { whenText: 'when a face-up Dinosaur-Type monster you control is destroyed and sent to the Graveyard' }),
    effect('If this card destroys itself: You can target 1 Dinosaur-Type monster in your Graveyard; add that target to your hand.', [
      move(pick([GY], 'mine', { ...M, race: 'Dinosaur' }, { target: true }), 'hand')], { from: [GY], whenText: 'if this card destroys itself' })]),
  'Particle Fusion': some(['Send, from your side of the field to the Graveyard, the Fusion Material', 'When you do: Banish this card from the Graveyard'], [
    spell('Fusion Summon 1 "Gem-Knight" Fusion Monster from your Extra Deck, using monsters you control as material.', [
      { do: 'fusion', filter: { named: 'Gem-Knight', frame: 'fusion', kind: 'monster' }, materials: { from: ['monsters'], side: 'mine' } },
      { do: 'mark', pick: all('monsters', 'mine', { ...UP, named: 'Gem-Knight', frame: 'fusion', arrived: true }), set: { particled: 'thisCard' }, say: 'It was Fusion Summoned with this card' }]),
    effect('When you Fusion Summon a monster with this card: Banish this card from the Graveyard to target 1 "Gem-Knight" Fusion Material Monster used for it; the Fusion Summoned monster gains that monster\'s ATK until the End Phase.', [
      move({ ...SELF, from: [GY] }, 'banished', cost),
      { do: 'mark', pick: pick([GY], 'mine', { ...M, named: 'Gem-Knight' }, { target: true, madeFrom: true }), set: { targeted: null }, say: 'Target 1 "Gem-Knight" monster used for the Fusion Summon' },
      stats(all('monsters', 'mine', { ...UP, gained: true }), 0, 0, 'turn', { atkOfCardLast: true, say: "The Fusion Summoned monster gains that monster's ATK until the End Phase" })],
    { from: [GY], whenText: 'when you Fusion Summon a monster with this card' })]),
};
