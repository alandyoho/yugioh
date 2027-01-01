// Attack reactions, monsters destroyed by battle, and small one-off effects.
import { SELF, pick, target, all, battled, move, summon, destroy, stats, lp, effect, spell, once, hard, some, MOVED_N } from './kit.js';

const M = { kind: 'monster' };
const UP = { kind: 'monster', faceUp: true };
const CARD = { kind: 'card' };
const GY = 'graveyard';
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const cost = { cost: true };
const tribute = { cost: true, tribute: true };
const inHand = { ...SELF, from: ['hand'] };
const inGrave = { ...SELF, from: [GY] };
const attacker = { attacker: true, from: ['monsters'], side: 'theirs', filter: {}, n: 1, all: false, upTo: false };
const need = (filter, more = {}) => ({ side: 'mine', min: 1, filter: { ...UP, ...filter }, ...more });
const direct = { whenText: 'when your opponent declares a direct attack', boardNeeds: [{ side: 'mine', none: true, filter: M }] };
const topPlant = { do: 'excavateTop', n: 1, filter: { ...M, race: 'Plant' }, takeAll: true, to: GY, rest: 'bottom', say: 'Excavate the top card of your Deck: a Plant monster goes to the graveyard, anything else to the bottom of your Deck' };

export default {
  'Hazy Glory': some('You can send this face-up card from the field', [spell('You can send this face-up card from the field to the Graveyard to target 1 "Hazy" card in your Graveyard, except "Hazy Glory"; add that target to your hand.', [
    move({ ...SELF, from: ['spelltraps'] }, GY, cost), move(pick(GY, 'mine', { ...CARD, named: 'Hazy', except: 'Hazy Glory' }, { target: true }), 'hand')])]),
  'Primordial Soup': some('Once per turn, during your Main Phase', [spell('Once per turn, during your Main Phase: You can shuffle up to 2 "Evolsaur" monsters from your hand into the Deck, then draw the same number of cards.', [
    move(pick('hand', 'mine', { ...M, named: 'Evolsaur' }, { n: 2, upTo: true }), 'deck'), { do: 'draw', n: MOVED_N }], { ...once(), ...MAIN })]),
  'Golden Gearbox': { effects: [spell('Select 1 face-up "Karakuri" monster on the field. It gains 500 ATK and 1500 DEF, until the End Phase.', [stats(target('either', { named: 'Karakuri' }), 500, 1500, 'turn')])] },
  Zombowwow: { effects: [
    effect('When this card declares an attack: This card gains 500 ATK.', [stats('self', 500, 0, null)], { trigger: 'attacks' }),
    effect('If this card on the field is destroyed and sent to the Graveyard: You can Special Summon 1 Level 1 monster with 0 ATK and DEF from your Deck. Its effects are negated, also it is destroyed during your next End Phase.', [
      summon(pick('deck', 'mine', { ...M, level: 1, atkMax: 0, defMax: 0 }), null, { negateSummoned: true, endPhase: 'destroy', endPhaseTurn: 'yourNext' })], { from: [GY], trigger: 'graveyard', fromField: true, destroyed: true })] },
  'Arcana Force VI - The Lovers': some('When this card is Summoned: Toss', [effect('When this card is Summoned: Toss a coin and apply the result while it is face-up on the field.', [{ do: 'coin', times: 1, atLeast: 1, wrong: true },
    { do: 'mark', self: true, set: { arcana: 'heads' }, coinRight: true, say: 'Heads: it counts as 2 Tributes for the Tribute Summon of an "Arcana Force" monster' }, { do: 'mark', self: true, set: { arcana: 'tails' }, coinWrong: true, say: "Tails: you can't Tribute Summon \"Arcana Force\" monsters" }], { trigger: 'summoned', how: 'any' })]),
  'Xyz Agent': { effects: [effect('If this card is in your Graveyard: You can target 1 "Utopia" Xyz Monster you control; attach this card from the Graveyard to it as an Xyz Material.', [
    { do: 'attach', attachSelf: true, pick: target('mine', { frame: 'xyz', named: 'Utopia' }) }], { from: [GY], ...MAIN, limit: { hard: true, per: 'duel', index: 0 } })] },
  'Morphtronics, Scramble!': { effects: [spell('When your opponent declares a direct attack while you control no monsters: Negate that attack and Special Summon 1 "Morphtronic" monster from your hand.', [
    { do: 'negateAttack' }, summon(pick('hand', 'mine', { ...M, named: 'Morphtronic' }))], direct)] },
  'Battle Instinct': { effects: [spell('When your opponent declares a direct attack and you control no monsters: Special Summon 1 Level 4 or lower Beast monster from your hand, in face-up Attack Position.', [
    summon(pick('hand', 'mine', { ...M, race: 'Beast', levelMax: 4 }), 'attack')], direct)] },
  'Defenders Intersect': { effects: [spell('During the Battle Phase: Defense Position monsters your opponent controls are changed to face-up Attack Position, and their effects are negated.', [
    { do: 'position', pick: all('monsters', 'theirs', { ...M, defense: true }), to: 'attack' }, { do: 'negate', pick: all('monsters', 'theirs', UP), sameTarget: true }], { timing: { turn: null, phases: ['battle'] } })] },
  'Black Potan': some('When a face-up Tuner monster(s) you control is removed', [effect('When a face-up Tuner monster you control is removed from the field: Gain 800 Life Points.', [lp('me', 800)], { whenText: 'when a face-up Tuner monster you control leaves the field' })]),
  'Gishki Noellia': { effects: [effect('When this card is Normal Summoned: You can excavate the top 5 cards of your Deck, send any excavated Ritual Spell Cards and "Gishki" monsters to the Graveyard, and place the others on the bottom of your Deck.', [
    { do: 'excavateTop', n: 5, filter: { anyOf: [{ kind: 'spell', sub: 'Ritual' }, { ...M, named: 'Gishki' }] }, takeAll: true, to: GY, rest: 'bottom', say: 'Excavate the top 5 cards of your Deck: Ritual Spells and "Gishki" monsters go to the graveyard, the others to the bottom of your Deck' }], { trigger: 'summoned', how: 'normal' })] },
  'Sylvan Mikorange': some(["When this card you control is destroyed by your opponent's card", 'Otherwise, place it on the bottom'], [effect("When this card you control is destroyed by your opponent's card and sent to your Graveyard: You can excavate the top card of your Deck; a Plant monster goes to the Graveyard, anything else to the bottom of your Deck.", [topPlant], { from: [GY], trigger: 'graveyard', fromField: true, destroyed: true, byOpponent: true })]),
  'Bujingi Raven': { effects: [effect('When a "Bujin" monster you control is destroyed by battle with an opponent\'s monster and sent to your Graveyard: You can send this card from your hand to the Graveyard; destroy that opponent\'s monster.', [
    move(inHand, GY, cost), destroy(battled())], { from: ['hand'], whenText: 'when a "Bujin" monster you control is destroyed by battle and sent to the Graveyard' })] },
  'Bujingi Crow': { effects: [effect('When a Beast-Warrior "Bujin" monster you control is targeted for an attack by an opponent\'s monster: You can send this card from your hand to the Graveyard; negate the attack, and if you do, inflict damage to your opponent equal to half the attacker\'s ATK.', [
    move(inHand, GY, cost), { do: 'choose', pick: attacker }, { do: 'negateAttack' }, lp('opponent', 0, { equalTo: 'atk', half: true, sign: -1 })], { from: ['hand'], ...hard(), whenText: 'when a Beast-Warrior "Bujin" monster you control is targeted for an attack (choose that monster)' })] },
  'Karakuri Klock': { effects: [spell('When a face-up Defense Position "Karakuri" monster is selected as an attack target: Destroy all face-up monsters your opponent controls.', [
    destroy(all('monsters', 'theirs', UP))], { whenText: 'when a face-up Defense Position "Karakuri" monster you control is selected as an attack target' })] },
  'Barrier Wave': { effects: [spell("When an opponent's monster declares an attack: Tribute 1 Synchro Monster; change all Attack Position monsters your opponent controls to Defense Position, then inflict damage to your opponent equal to the attacking monster's DEF.", [
    move(pick('monsters', 'mine', { ...UP, frame: 'synchro' }), GY, tribute), { do: 'position', pick: all('monsters', 'theirs', { ...M, attackPosition: true }), to: 'defense' }, { do: 'choose', pick: pick('monsters', 'theirs', {}, { attacker: true }) }, lp('opponent', 0, { equalTo: 'def', sign: -1 })], { trigger: 'attackDeclared' })] },
  'Ironhammer the Giant': some('If you control "D.D. Esper Star Sparrow"', [effect('If you control "D.D. Esper Star Sparrow", "Beast-Warrior Puma" and "Phoenix Beast Gairuda", you can Special Summon this card from your hand.', [summon(inHand)],
    { from: ['hand'], ...MAIN, boardNeeds: ['D.D. Esper Star Sparrow', 'Beast-Warrior Puma', 'Phoenix Beast Gairuda'].map((n) => need({ names: [n] })) })]),
  'Unicorn Beacon': { effects: [spell('Banish 1 card in your hand; Special Summon 1 banished Level 5 or lower Beast or Winged Beast monster in Attack Position.', [
    move(pick('hand', 'mine', CARD), 'banished', cost), summon(pick('banished', 'either', { ...M, levelMax: 5, anyOf: [{ race: 'Beast' }, { race: 'Winged Beast' }] }, { notLast: true }), 'attack')])] },
  'Overlay Owl': { effects: [effect('Once per turn: You can pay 600 Life Points; detach 1 Xyz Material from a monster on the field.', [
    lp('me', -600, cost), { do: 'detach', n: 1, pick: pick('monsters', 'either', { ...UP, frame: 'xyz', hasMaterial: true }) }], { ...once(), ...MAIN })] },
  'Worm Prince': some('Destroy this card during the End Phase if', [effect('During the End Phase, if you do not control another Reptile "Worm" monster: Destroy this card.', [destroy(SELF)],
    { trigger: 'phase', phase: 'end', turn: 'both', boardNeeds: [{ side: 'mine', none: true, other: true, filter: { ...UP, race: 'Reptile', named: 'Worm' } }] })]),
  'Genex Solar': some('Inflict 500 damage to your opponent each time', [effect('Each time a face-up "Genex" monster you control is sent to the Graveyard: Inflict 500 damage to your opponent.', [lp('opponent', -500)], { whenText: 'when a face-up "Genex" monster you control is sent to the Graveyard' })]),
};
