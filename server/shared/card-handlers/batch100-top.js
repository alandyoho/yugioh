// Marks a battle reads later this turn, and cards that step in when something is targeted or answered.
import { SELF, pick, target, all, move, summon, destroy, effect, spell, once } from './kit.js';

const CARD = { kind: 'card' };
const M = { kind: 'monster' };
const UP = { kind: 'monster', faceUp: true };
const GY = 'graveyard';
const FROM_HAND = { ...SELF, from: ['hand'] };
const FROM_GY = { ...SELF, from: [GY] };
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const cost = { cost: true };
const FOE = { battled: true, from: ['monsters'], side: 'theirs', filter: M, n: 1, all: false, upTo: false };
const KNIGHT = { ...M, attribute: 'LIGHT', race: 'Beast-Warrior' };
const mark = (key, p, say) => ({ do: 'mark', pick: p, set: { [key]: 'turn' }, say });

export default {
  'Voltanis the Adjudicator': { effects: [
    effect('After 1 of your Counter Trap Cards has resolved: You can Tribute all monsters you control to Special Summon this card from your hand, then you can destroy cards your opponent controls, up to the number of Fairy monsters you Tributed.', [
      move(all('monsters', 'mine', M), GY, { cost: true, tribute: true }), summon(FROM_HAND, null, { keepMoved: true, addPicks: true }),
      destroy(pick(['monsters', 'spelltraps'], 'theirs', CARD, { upTo: true, countLast: { filter: { race: 'Fairy', except: 'Voltanis the Adjudicator' } } }))], { from: ['hand'], trigger: 'counterTrap', boardNeeds: [{ side: 'mine', min: 1, filter: M }] })] },
  'Naturia Stag Beetle': { effects: [
    effect("Once per turn, during this card's attack, when your opponent activates a card or effect: You can Special Summon 1 \"Naturia\" monster from your Graveyard.", [
      summon(pick(GY, 'mine', { ...M, named: 'Naturia' }, { target: true }))], { ...once(), timing: { turn: 'mine', phases: ['battle'] }, ownNeeds: { attackedNow: true }, whenText: 'when your opponent activates a card or effect' })] },
  'Vivid Knight': { effects: [
    effect("When an opponent's monster declares an attack on a LIGHT Beast-Warrior monster you control: Banish that monster until your next Standby Phase, and if you do, Special Summon this card from your hand.", [
      move({ battling: true, from: ['monsters'], side: 'mine', filter: KNIGHT, n: 1, all: false, upTo: false }, 'banished', { comesBack: { when: 'standby' } }), summon(FROM_HAND, null, { ifDone: true })], {
      from: ['hand'], trigger: 'attackDeclared', otherTargeted: KNIGHT }),
    effect('When your opponent targets exactly 1 LIGHT Beast-Warrior monster you control with a card effect: Banish that monster until your next Standby Phase, and if you do, Special Summon this card from your hand.', [
      move(pick('monsters', 'mine', KNIGHT), 'banished', { comesBack: { when: 'standby' }, say: 'Banish the monster your opponent targeted until your next Standby Phase' }), summon(FROM_HAND, null, { ifDone: true })], {
      from: ['hand'], whenText: 'when your opponent targets exactly 1 LIGHT Beast-Warrior monster you control, and no other cards, with a card effect', boardNeeds: [{ side: 'mine', min: 1, filter: KNIGHT }] })] },
  'Naturia White Oak': { effects: [
    effect("When this card is targeted by an opponent's card effect: You can send this face-up card to the Graveyard; Special Summon 2 Level 4 or lower \"Naturia\" monsters from your Deck. They cannot declare an attack, and are destroyed during your End Phase.", [
      move(SELF, GY, cost), summon(pick('deck', 'mine', { ...M, named: 'Naturia', levelMax: 4 }, { n: 2 }), null, { noAttack: true, endPhase: 'destroy', endPhaseTurn: 'mine' })], { whenText: "when this card is targeted by an opponent's card effect" })] },
  "Tuner's Scheme": { effects: [
    spell("When a Synchro Monster is Special Summoned to your opponent's side of the field: Take control of that Synchro Monster while this card is face-up. It is banished when it leaves the field.", [
      move(pick('monsters', 'theirs', { ...UP, frame: 'synchro', arrived: true }), 'field', { control: true, position: 'keep', whileFaceUp: true, banishOnLeave: true })], { whenText: 'when your opponent Special Summons a Synchro Monster' })] },
  'X-Saber Souza': { effects: [
    effect('You can Tribute 1 "X-Saber" monster; this turn, at the start of the Damage Step, if this card battles an opponent\'s monster: Destroy that monster.', [
      move(pick('monsters', 'mine', { ...M, named: 'X-Saber' }, { notSelf: true }), GY, { cost: true, tribute: true }), mark('souzaTurn', SELF, 'This turn, it destroys a monster it battles at the start of the Damage Step')], { choice: 'battle', ...MAIN }),
    effect('You can Tribute 1 "X-Saber" monster; this turn, this card cannot be destroyed by Trap effects.', [
      move(pick('monsters', 'mine', { ...M, named: 'X-Saber' }, { notSelf: true }), GY, { cost: true, tribute: true }), mark('trapproofTurn', SELF, "It can't be destroyed by Trap effects this turn")], { choice: 'trap', timing: { turn: null } }),
    effect("At the start of the Damage Step, if this card battles an opponent's monster: Destroy that monster.", [destroy(FOE)], { trigger: 'damageStep', dsWhen: 'start', dsRole: 'any', dsFoe: {}, dsSelf: { markTurn: 'souzaTurn' }, noResponse: true })] },
  'Blackwing - Boreas the Sharp': { effects: [
    effect('During your Main Phase 1: You can banish this card from the Graveyard, then target 1 "Blackwing" monster you control; if it attacks this turn, you take no battle damage from that attack, it is not destroyed by that battle, and the monster it battled is destroyed after damage calculation.', [
      move(FROM_GY, 'banished', cost), mark('boreasTurn', target('mine', { named: 'Blackwing' }), 'If it attacks this turn: no battle damage to you, it is not destroyed, and the monster it battled is destroyed')], { from: [GY], timing: { turn: 'mine', phases: ['main1'] } })] },
  'Phantom Beast Thunder-Pegasus': { effects: [
    effect("When your opponent's monster declares an attack: You can banish this card from your Graveyard; you take no battle damage from battles with 1 \"Phantom Beast\" monster or \"Gazelle the King of Mythical Beasts\" this turn, and it is not destroyed by battle.", [
      move(FROM_GY, 'banished', cost), { do: 'protect', pick: pick('monsters', 'mine', { ...M, anyOf: [{ named: 'Phantom Beast' }, { names: ['Gazelle the King of Mythical Beasts'] }] }), battle: true, say: 'Choose 1 "Phantom Beast" monster or "Gazelle the King of Mythical Beasts": it is not destroyed by battle this turn' },
      { do: 'mark', pick: pick('monsters', 'mine', M, { amongLast: true }), set: { unhurtTurn: 'turn' }, say: 'You take no battle damage from its battles this turn' }], { from: [GY], whenText: "when an opponent's monster declares an attack" })] },
};
