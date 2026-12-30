// More ATK/DEF changes in battle, and Summons and attacks that a few shared rules made possible.
import { SELF, pick, target, all, battled, move, summon, stats, effect, spell, hard, some, once } from './kit.js';

const UP = { kind: 'monster', faceUp: true };
const GY = 'graveyard';
const cost = { cost: true };
const battling = { from: ['monsters'], side: 'mine', filter: {}, n: 1, all: false, upTo: false, battling: true };
const mark = (p, set, say) => ({ do: 'mark', pick: p, set, say });
const swordsman = { ...UP, named: 'Six Samurai' };

export default {
  // "Cannot attack directly" and its three attacks: restrictions.js.
  'Vision HERO Trinity': some(['After this card is Fusion Summoned, for the rest', 'This Fusion Summoned card can make a second'], [effect('When this card is Fusion Summoned: Its ATK becomes double its original ATK for the rest of this turn, and it can attack up to 3 times during each Battle Phase.', [
    stats('self', 0, 0, 'turn', { set: { atk: 'doubleOriginal' } }), { do: 'mark', self: true, set: { moreAttacks: 2 }, say: 'It can make a second and third attack during each Battle Phase' }], { trigger: 'summoned', how: 'fusion', noResponse: true })]),
  'Bujingi Sinyou': some(["During either player's Damage Step, if a", 'You can only use this effect of "Bujingi Sinyou"'], [effect("During the Damage Step, if a Beast-Warrior \"Bujin\" monster you control battles an opponent's monster: You can banish this card from your Graveyard; your monster gains the opponent's monster's current ATK until the end of the Damage Step, and the battle damage your opponent takes is halved.", [
    move({ ...SELF, from: [GY] }, 'banished', cost), stats(battling, 0, 0, 'attack', { equal: { of: 'battled', stats: ['atk'], from: ['atk'], original: false, half: false, sign: 1, set: false } }), mark(battling, { halfBattleTurn: 'turn' }, 'The battle damage your opponent takes is halved')], { from: [GY], trigger: 'damageCalc', dcZones: [GY], dcMatch: { named: 'Bujin', race: 'Beast-Warrior' }, ...hard() })]),
  'Miracle Locus': { effects: [spell('Target 1 face-up Attack Position monster you control; your opponent draws 1 card, and that monster gains 1000 ATK and can attack monsters twice this turn. Your opponent takes no battle damage from its battles this turn.', [
    { do: 'choose', pick: target('mine', { attackPosition: true }) }, { do: 'drawTheirs', n: 1 }, stats(pick('monsters', 'mine', UP), 1000, 0, 'turn', { sameTarget: true }),
    { do: 'attackTwice', pick: pick('monsters', 'mine', UP), sameTarget: true, monstersOnly: true }, { ...mark(pick('monsters', 'mine', UP), { harmlessTurn: 'turn' }, 'Your opponent takes no battle damage from its battles this turn'), sameTarget: true }])] },
  'Meteorain': { effects: [spell('This turn, your monsters inflict piercing battle damage.', [
    mark(all('monsters', 'mine', { kind: 'monster' }), { pierceTurn: 'turn' }, 'Your monsters inflict piercing battle damage this turn')])] },
  'Construction Train Signal Red': some(["When an opponent's monster declares an attack", 'This card cannot be destroyed by that battle'], [effect("When an opponent's monster declares an attack: You can Special Summon this card from your hand; the attack goes to it, and it isn't destroyed by that battle.", [
    summon({ ...SELF, from: ['hand'] }, null), { do: 'protect', pick: pick('monsters', 'mine', { names: ['Construction Train Signal Red'] }), battle: true, ifDone: true }, { do: 'redirectAttack', self: true, ifDone: true }], { from: ['hand'], trigger: 'attackDeclared' })]),
  'Wattcastle': some('Any monster that attacks a "Watt" monster', [spell('After damage calculation, if a monster attacked a "Watt" monster: The attacking monster loses 1000 ATK.', [
    stats(battled(UP), -1000, 0)], { whenText: 'when a monster has finished attacking a "Watt" monster', noResponse: true })]),
  'Swift Samurai Storm!': some('Each turn, after the first time a "Six Samurai"', [spell('Each turn, after the first time a "Six Samurai" monster you control battles: All "Six Samurai" monsters you control gain 300 ATK until the end of this turn.', [
    stats(all('monsters', 'mine', swordsman), 300, 0, 'turn')], { whenText: 'when a "Six Samurai" monster you control has battled', noResponse: true, ...once() })]),
  'Element Doom': some(['This monster gets the following effect(s) while', "WIND: If this card destroyed your opponent's monster by battle"], [effect("While there is a WIND monster on the field: If this card destroys an opponent's monster by battle, it can attack once again in a row.", [
    { do: 'attackTwice', pick: SELF }], { trigger: 'battleKill', noResponse: true, boardNeeds: [{ fieldHas: { ...UP, attribute: 'WIND' } }] })]),
};
