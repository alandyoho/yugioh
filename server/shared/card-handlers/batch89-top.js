// Cards that wear another card, or are worn by one, and what the server then keeps for them.
import { SELF, pick, target, move, summon, stats, effect, spell, some, once } from './kit.js';

const M = { kind: 'monster' };
const UP = { kind: 'monster', faceUp: true };
const GY = 'graveyard';
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };

export default {
  'Iron Chain Snake': some('During your Main Phase, you can equip this card', [
    effect('During your Main Phase, you can equip this card to 1 face-up monster your opponent controls. That monster loses 800 ATK and DEF.', [{ do: 'equipSelf', pick: pick('monsters', 'theirs', UP) }], MAIN)]),
  'Super Crashbug': some('Must first be Special Summoned', [
    effect('Special Summon this card (from your hand) in face-up Defense Position, by banishing "Crashbug X", "Crashbug Y", and "Crashbug Z" from your Graveyard.', [
      ...['X', 'Y', 'Z'].map((l) => move(pick(GY, 'mine', { ...M, names: [`Crashbug ${l}`] }), 'banished', { cost: true })), summon({ ...SELF, from: ['hand'] }, 'defense')], { from: ['hand'], ...MAIN })]),
  'Soul Devouring Bamboo Sword': some('Select 1 monster equipped with a "Bamboo Sword"', [
    spell('Select 1 monster equipped with a "Bamboo Sword" Equip Spell Card.', [
      { do: 'mark', pick: pick('monsters', 'either', UP, { hasEquip: '*Bamboo Sword' }), set: { bambooBy: 'self' }, say: 'If it inflicts battle damage to your opponent while equipped with a "Bamboo Sword" card, they skip their next Draw Phase' }])]),
  'At One With the Sword': some(['Activate while the only monster you control', 'Equip this card to that monster', 'If it destroys your opponent'], [
    spell('Activate while the only monster you control is 1 face-up "X-Saber" monster. Equip this card to that monster. It gains 800 ATK.', [{ do: 'equipSelf', pick: pick('monsters', 'mine', { ...UP, named: 'X-Saber' }) }],
      { boardNeeds: [{ side: 'mine', min: 1, exactly: true, filter: M }, { side: 'mine', min: 1, filter: { ...UP, named: 'X-Saber' } }] }),
    effect("If the equipped monster destroys your opponent's monster by battle, draw 1 card.", [{ do: 'draw', n: 1 }], { from: ['spelltraps'], trigger: 'equippedKill', noResponse: true })]),
  'Power-Up Adapter': some(['After activation, treat this card as an Equip Card', 'Then, select 1 face-up monster on the field', 'It gains ATK equal to the ATK of the equipped monster'], [
    spell('Equip this card to 1 face-up "Morphtronic" monster you control. The equipped monster cannot attack. Then, select 1 other face-up monster on the field. It gains ATK equal to the ATK of the equipped monster.', [
      { do: 'equipSelf', pick: pick('monsters', 'mine', { ...UP, named: 'Morphtronic' }) },
      stats(pick('monsters', 'either', UP, { notLast: true }), 0, 0, null, { equal: { of: 'last', stats: ['atk'], from: ['atk'], original: false, half: false, sign: 1, set: false } })])]),
  'Super Vehicroid - Stealth Union': some('Once per turn: You can target 1 face-up non-Machine', [
    effect('Once per turn: You can target 1 face-up non-Machine monster on the field; equip that target to this card.', [{ do: 'equipTo', pick: target('either', { notRace: 'Machine' }) }], { ...MAIN, ...once() })]),
};
