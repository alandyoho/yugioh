// Cards the reader can't work out from their text (round 81).
import { effect, move, once, pick, some, spell, stats, target } from './kit.js';

const M = { kind: 'monster' }, GY = 'graveyard';
const NEOS = { ...M, anyOf: [{ named: 'Neos' }, { named: 'Neo Space' }, { named: 'Neo-Spacian' }, { named: 'HERO' }] };
const SPELL = { kind: 'spell' };
const discard = move(pick('hand', 'mine', SPELL), GY, { cost: true, discard: true, say: 'Discard 1 Spell Card' });
const theirs = (filter, more) => pick(GY, 'theirs', { ...SPELL, ...filter }, { target: true, ...more });

export default {
  'Genomix Fighter': some(['You can Normal Summon this card without Tributing', 'Once per turn: You can declare 1 Monster Type', 'If you activate this effect, you cannot Normal or Special Summon'], [
    effect('Once per turn: You can declare 1 Monster Type; if this card is used as a Synchro Material Monster this turn, treat this card and the other Synchro Material Monsters as that Monster Type for that Synchro Summon. If you activate this effect, you cannot Normal or Special Summon monsters for the rest of this turn, except monsters with the declared Monster Type.', [
      { do: 'declare', what: 'race', any: true, say: 'Declare 1 Monster Type' },
      { do: 'mark', self: true, set: { genomix: 'declared', genomixTurn: 'turn' }, say: 'This turn, Synchro Materials used with this card are that Type' },
      { do: 'turnLock', kind: 'noSummon', about: 'declaredType', say: 'You can only Summon monsters of that Type this turn' }], once())]),
  Bujincident: some(['Target 1 "Bujin" Xyz Monster you control', 'Until your 2nd End Phase after activation', 'During your 2nd End Phase after activation'], [
    spell('Target 1 "Bujin" Xyz Monster you control; banish it, and if you do, return all monsters on the field to the hand. Until your 2nd End Phase after activation, neither player can Summon monsters nor take damage (but can Normal Set). During your 2nd End Phase after activation: Target 1 "Bujin" monster in your Graveyard; Special Summon the monster banished by this effect, and if you do, attach that target to it as an Xyz Material.', [
      move(target('mine', { named: 'Bujin', frame: 'xyz' }), 'banished', { say: 'Banish 1 "Bujin" Xyz Monster you control' }),
      { do: 'later', at: 'end', whose: 'mine', nth: 2, counted: true, kind: 'bujinBack', say: 'It comes back in your 2nd End Phase, with a "Bujin" monster from your graveyard as its material' },
      { do: 'lockBoth', throughEnd: 2, kinds: ['noSummon', 'noDamage'], say: 'Until your 2nd End Phase, neither player can Summon monsters or take damage' },
      move(pick('monsters', 'either', M, { n: 60, all: true }), 'hand', { say: 'Return all monsters on the field to the hand' })])]),
  'Elemental HERO Divine Neos': some(['Must be Fusion Summoned using any 5', 'Once per turn: You can banish 1 "Neos"'], [
    effect('Once per turn: You can banish 1 "Neos", "Neo Space", "Neo-Spacian", or "HERO" monster from your Graveyard; this card gains 500 ATK, and until the End Phase it also gains the banished monster\'s effects.', [
      { do: 'choose', pick: pick(GY, 'mine', NEOS), say: 'Choose 1 "Neos", "Neo Space", "Neo-Spacian" or "HERO" monster in your graveyard' },
      { do: 'copyCard', pick: pick(GY, 'mine', M), sameTarget: true, ifLastIs: { ...M, anyOf: [{ sub: 'Effect' }, { sub: 'Tuner' }, { frame: 'fusion' }] }, say: "This card has that monster's effects until the End Phase" },
      move(pick(GY, 'mine', M), 'banished', { sameTarget: true, say: 'Banish it' }),
      stats('self', 500, 0, null, { say: 'This card gains 500 ATK' })], once())]),
  'Double Spell': some(['Discard 1 Spell Card, then target 1 Spell Card'], [
    spell('Discard 1 Spell Card, then target 1 Normal, Quick-Play, Continuous or Field Spell Card in your opponent\'s Graveyard; use it as if it were yours.', [
      discard,
      { do: 'choose', pick: theirs({ notNames: ['Double Spell'], anyOf: [{ sub: 'Normal' }, { sub: 'Quick-Play' }, { sub: 'Continuous' }, { sub: 'Field' }] }, { usableSpell: true }), say: "Target 1 Spell in your opponent's graveyard" },
      { do: 'placeSpell', pick: theirs({}), sameTarget: true, ifLastIs: { ...SPELL, sub: 'Continuous' }, say: 'Place it face-up in your Spell & Trap Zone' },
      { do: 'fieldSpell', pick: theirs({}), sameTarget: true, ifLastIs: { ...SPELL, sub: 'Field' }, say: 'Place it face-up in your Field Zone' },
      { do: 'copyChosen', ifLastIs: { ...SPELL, anyOf: [{ sub: 'Normal' }, { sub: 'Quick-Play' }] }, say: "Use that Spell's effect" }]),
    spell('Discard 1 Spell Card, then target 1 Equip Spell Card in your opponent\'s Graveyard; equip it to a monster on the field.', [
      discard,
      { do: 'choose', pick: pick('monsters', 'either', { ...M, faceUp: true }), say: 'Choose the monster to equip' },
      { do: 'equipHere', toLast: true, pick: theirs({ sub: 'Equip' }), say: "Equip it with 1 Equip Spell from your opponent's graveyard" }],
    { boardNeeds: [{ side: 'theirs', pile: GY, min: 1, filter: { ...SPELL, sub: 'Equip' } }] })]),
  'Fake Feather': some(['Send 1 "Blackwing" monster from your hand', 'The effect of this card will be same'], [
    spell('Send 1 "Blackwing" monster from your hand to the Graveyard and select 1 Normal Trap Card in your opponent\'s Graveyard. The effect of this card will be same as the selected Normal Trap Card.', [
      move(pick('hand', 'mine', { ...M, named: 'Blackwing' }), GY, { cost: true, say: 'Send 1 "Blackwing" monster from your hand to the graveyard' }),
      { do: 'choose', pick: pick(GY, 'theirs', { kind: 'trap', sub: 'Normal' }, { target: true, copyable: true }), say: "Select 1 Normal Trap in your opponent's graveyard" },
      { do: 'copyChosen', noCost: true, say: "This card's effect becomes that Trap's" }])]),
};
