// Cards that count what was just Tributed, destroyed or banished, and a few traps for the Damage Step.
import { SELF, pick, target, all, battled, move, summon, destroy, lp, effect, spell, some, once, MANY } from './kit.js';

const M = { kind: 'monster' };
const UP = { kind: 'monster', faceUp: true };
const CARD = { kind: 'card' };
const GY = 'graveyard';
const cost = { cost: true };

export default {
  'Seal of the Ancients': some(['Pay 1000 Life Points', 'Pick up and see all face-down cards'], [
    spell("Pay 1000 Life Points; look at all face-down cards your opponent controls.", [lp('me', -1000, cost), { do: 'look', setCards: true, setMonsters: true }])]),
  'Cybernetic Zone': some(['Select 1 face-up Machine-Type Fusion Monster', 'When that monster is returned to the field', 'During your next Standby Phase, destroy it'], [
    spell('Banish 1 face-up Machine-Type Fusion Monster you control until the End Phase; when it returns, double its ATK. Destroy it during your next Standby Phase.', [
      move(target('mine', { ...UP, race: 'Machine', frame: 'fusion' }), 'banished'),
      { do: 'later', at: 'end', thisTurn: true, kind: 'toField', doubleAtk: true, say: 'It returns during the End Phase with double its ATK' },
      { do: 'later', at: 'standby', whose: 'mine', nth: 1, kind: 'destroy', say: 'It is destroyed during your next Standby Phase' }])]),
  'Virus Cannon': { effects: [spell('Tribute any number of monsters, except Tokens; your opponent sends an equal number of Spells from their Deck to the GY.', [
    move(pick('monsters', 'mine', { ...M, notFrame: 'token' }, { n: MANY, upTo: true }), GY, { cost: true, tribute: true }),
    { do: 'theirStep', step: move(pick('deck', 'mine', { kind: 'spell' }, { nMoved: true }), GY), say: 'Your opponent sends as many Spells from their Deck to the graveyard' }])] },
  'Absorbing Jar': { effects: [effect('FLIP: Destroy all Set Spell/Trap Cards on the field, then each player draws 1 card for each of the cards they controlled that was destroyed by this effect. You cannot Set any cards this turn.', [
    destroy(all('spelltraps', 'either', { ...CARD, faceDown: true })), { do: 'draw', n: 1, drawOfSide: 'mine' }, { do: 'drawTheirs', n: 1, drawOfSide: 'theirs' },
    { do: 'turnLock', kind: 'noSet', say: "You can't Set any cards this turn" }], { trigger: 'flip' })] },
  'Dark Lucius LV8': { effects: [effect("If this card was Special Summoned by the effect of \"Dark Lucius LV6\", banish your opponent's monsters destroyed by battle with this card.", [
    move({ battled: true, from: [GY], side: 'theirs', filter: M, n: 1, all: false, upTo: false }, 'banished')], { trigger: 'battleKill', noResponse: true, ownNeeds: { summonedByNamed: 'Dark Lucius LV6' } })] },
  'Spawn Alligator': { effects: [effect('During the End Phase of the turn this card was Tribute Summoned by Tributing a Reptile-Type monster: Target 1 monster that was used for its Tribute Summon; Special Summon it from the Graveyard.', [
    summon(pick(GY, 'mine', { ...M, leftNow: true }, { target: true, usedForSelf: true }))], { trigger: 'phase', phase: 'end', turn: 'both', summonedThisTurn: true, ownNeeds: { tributedWith: { race: 'Reptile' } } })] },
  'Elemental Absorber': { effects: [spell("Banish 1 Monster Card in your hand to activate this card. Your opponent's monsters that have the same Attribute cannot declare an attack.", [
    move(pick('hand', 'mine', M), 'banished', cost), { do: 'mark', self: true, set: { absorbs: 'attributeOfLast' }, say: "Your opponent's monsters with its Attribute can't attack" }])] },
  'Geomancer of the Ice Barrier': { effects: [effect('Discard 1 card and declare 1 Attribute. This card cannot be selected as an attack target by monsters with that Attribute. This effect can only be used once while this card is face-up on the field.', [
    move(pick('hand', 'mine', CARD), GY, { cost: true, discard: true }), { do: 'declare', what: 'attribute', any: true }, { do: 'mark', self: true, set: { geoWard: 'declared' }, say: "Monsters with that Attribute can't attack this card" }], { whileUp: true, ...once() })] },
  'Nordic Relic Laevateinn': { effects: [spell('Target 1 face-up monster on the field that destroyed a monster by battle this turn; destroy it.', [
    destroy(target('either', {}, { killerNow: true }))])] },
  'Heroic Retribution Sword': some('After damage calculation: Destroy any opponent', [
    effect("After damage calculation: Destroy any opponent's monster that battles the equipped monster.", [destroy(battled(M))], { from: ['spelltraps'], trigger: 'equippedBattled', noResponse: true })]),
  'Power Giant': some(['You can Special Summon this card', "If you do, decrease this card's Level"], [
    effect('You can Special Summon this card (from your hand) by sending 1 Level 4 or lower monster from your hand to the Graveyard. If you do, decrease its Level by the Level of that monster.', [
      move(pick('hand', 'mine', { ...M, levelMin: 1, levelMax: 4 }, { notSelf: true }), GY, cost), summon({ ...SELF, from: ['hand'] }, null, { keepMoved: true }),
      { do: 'level', pick: SELF, by: 0, byLevelOfLast: -1, paid: true, say: "Decrease this card's Level by that monster's Level" }], { from: ['hand'], timing: { turn: 'mine', phases: ['main1', 'main2'] } })]),
};
