// Cards outside saved Decks that the audit of 1 January 2027 found: Summoned from the Deck, or lasting too long or not long enough.
import { SELF, pick, target, move, summon, stats, all, effect, spell, some } from './kit.js';

const M = { kind: 'monster' };
const GY = 'graveyard';
const FIGHTER = { battling: true, from: ['monsters'], side: 'mine', filter: M, n: 1, all: false, upTo: false };
// Metalzoa, Red-Eyes Black Metal Dragon: out of the Deck, for the monster wearing Metalmorph.
const metal = (name) => some(['You can Special Summon this card', 'Must first be Special Summoned'], [
  effect(`You can Special Summon this card (from your Deck) by Tributing "${name}" equipped with "Metalmorph".`, [
    move(pick('monsters', 'mine', { ...M, faceUp: true, names: [name] }, { wearsNamed: 'Metalmorph', wearsExactly: true }), GY, { cost: true, tribute: true, say: `Tribute "${name}" equipped with "Metalmorph"` }),
    summon({ ...SELF, from: ['deck'] })], { from: ['deck'] })]);

export default {
  Metalzoa: metal('Zoa'),
  'Red-Eyes Black Metal Dragon': metal('Red-Eyes B. Dragon'),
  // Its Summon counts as a "Gladiator Beast" monster's, so what that monster does when Summoned that way is offered.
  'Test Tiger': some('You can Tribute this card to target 1 face-up "Gladiator Beast"', [
    effect('You can Tribute this card to target 1 face-up "Gladiator Beast" monster you control; shuffle that target into the Deck, then Special Summon 1 "Gladiator Beast" monster from your Deck.', [
      move(SELF, GY, { cost: true, tribute: true }), move(target('mine', { named: 'Gladiator Beast' }), 'deck'),
      summon(pick('deck', 'mine', { ...M, named: 'Gladiator Beast' }), null, { summonAs: { name: 'Gladiator Beast', type: 'Effect Monster' } })])]),
  "Shien's Squire": some('During damage calculation', [
    effect('During damage calculation, if a "Six Samurai" monster you control battles: You can send this card from your hand to the Graveyard; that monster cannot be destroyed by battle this turn.', [
      move({ ...SELF, from: ['hand'] }, GY, { cost: true }), { do: 'battleMod', mod: 'safe', say: "Your monster isn't destroyed by this battle" }, { do: 'protect', pick: FIGHTER, battle: true, say: "It can't be destroyed by battle this turn" }],
    { from: ['hand'], trigger: 'damageCalc', dcWho: 'mine', dcRole: 'any', dcFilter: { named: 'Six Samurai' } })]),
  'Raging Mad Plants': { effects: [spell('All Plant-Type monsters you currently control gain 300 ATK for each Plant-Type monster currently in your Graveyard, until the end of this turn. During the End Phase, destroy all Plant-Type monsters you control.', [
    stats(all('monsters', 'mine', { ...M, race: 'Plant', faceUp: true }), 300, 0, 'turn', { per: { places: [{ zone: GY, side: 'mine' }], filter: { race: 'Plant', kind: 'monster' }, text: 'Plant-Type monster in your Graveyard' } }),
    { do: 'later', at: 'end', thisTurn: true, kind: 'destroy', allOf: { ...M, race: 'Plant' }, say: 'During the End Phase, destroy all Plant monsters you control' }])] },
  // The turn it's activated, and until the end of the opponent's next turn (turn-locks.js checks Summons made before).
  'Red Dragon Vase': some(['If you control a "Red Dragon Archfiend": Draw 2', 'You cannot Normal or Special Summon monsters the turn'], [
    spell('If you control a "Red Dragon Archfiend": Draw 2 cards. You cannot Normal or Special Summon monsters this turn, or until the end of your opponent\'s next turn.', [
      { do: 'turnLock', kind: 'noSummon', turns: [0, 1], say: "You can't Normal or Special Summon until the end of your opponent's next turn" }, { do: 'draw', n: 2 }],
    { boardNeeds: [{ side: 'mine', min: 1, filter: { named: 'Red Dragon Archfiend', exactName: true, kind: 'card', faceUp: true } }] })]),
};
