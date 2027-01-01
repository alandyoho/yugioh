// More of the most-viewed open cards: Tributes for damage, equips, and one-off Traps.
import { SELF, DECLARED, MANY, MOVED_N, pick, target, all, battled, move, summon, destroy, stats, lp, effect, spell, once, hard, some } from './kit.js';

const M = { kind: 'monster' };
const UP = { kind: 'monster', faceUp: true };
const CARD = { kind: 'card' };
const GY = 'graveyard';
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const cost = { cost: true };
const tribute = { cost: true, tribute: true };
const discard = { cost: true, discard: true };
const inGrave = { ...SELF, from: [GY] };
const choose = (p) => ({ do: 'choose', pick: p });
const NORMAL = { ...M, frame: 'normal' };
const inzektor = [effect('Once per turn: You can equip 1 "Inzektor" monster from your hand or Graveyard to this card.', [
  { do: 'equipTo', pick: pick(['hand', GY], 'mine', { ...M, named: 'Inzektor' }, { notSelf: true }) }], { ...once(), ...MAIN })];
const duston = (what, step) => some('When this card on the field is destroyed', ['mine', 'theirs'].map((heldBy) => effect(`When this card on the field is destroyed: ${what}`, [step(heldBy)], { from: [GY], trigger: 'graveyard', fromField: true, destroyed: true, heldBy })));

export default {
  'Emperor of Prophecy': some(['You can banish both 1 face-up Spellcaster', 'You can only use the effect of', 'This card cannot attack during the turn'], [effect('You can banish both 1 face-up Spellcaster monster you control, except this card, and 1 "Spellbook" card from your Graveyard, then target 1 face-up monster your opponent controls; take control of it until the End Phase. This card cannot attack this turn.', [
    move(pick('monsters', 'mine', { ...UP, race: 'Spellcaster' }, { notSelf: true }), 'banished', cost), move(pick(GY, 'mine', { ...CARD, named: 'Spellbook' }), 'banished', cost),
    move(target('theirs'), 'field', { control: true, position: 'keep', untilEndPhase: true }), { do: 'selfNoAttack' }], { ...hard(), ...MAIN })]),
  'Attention!': { effects: [spell('Target 1 face-up Level 5 or lower monster your opponent controls; destroy all face-up monsters on the field with a different Level than it.', [
    choose(target('theirs', { levelMin: 1, levelMax: 5 })), destroy(all('monsters', 'either', { ...UP, levelMin: 1 }, { notLevelOfLast: true }))])] },
  'Call of the Reaper': { effects: [spell('Activate only when a monster is Special Summoned from your Graveyard. Special Summon 1 "Supay" or 1 "Fire Ant Ascator" from your Graveyard.', [
    summon(pick(GY, 'mine', { ...M, names: ['Supay', 'Fire Ant Ascator'] }, { target: true }))], { whenText: 'when a monster is Special Summoned from your Graveyard' })] },
  'Caravan of the Ice Barrier': { effects: [effect('Once per turn: You can select 2 "Ice Barrier" monsters in your Graveyard. Return them to the Deck and each player draws 1 card.', [
    move(pick(GY, 'mine', { ...M, named: 'Ice Barrier' }, { n: 2, target: true }), 'deck'), { do: 'draw', n: 1, ifDone: true }, { do: 'drawTheirs', n: 1 }], { ...once(), ...MAIN, boardNeeds: [{ pile: GY, min: 2, filter: { ...M, named: 'Ice Barrier' } }] })] },
  'Karakuri Showdown Castle': some('When a face-up "Karakuri" monster you control selects', [spell("When a face-up \"Karakuri\" monster you control selects an opponent's face-up monster as an attack target: You can change the target's battle position.", [
    { do: 'position', pick: battled(UP), to: 'other' }], { whenText: 'when a face-up "Karakuri" monster you control selects an opponent\'s face-up monster as an attack target' })]),
  'Knight of the Red Lotus': { effects: [
    effect('If you have exactly 3 Normal Monsters in your Graveyard, you can Special Summon this card from your hand by banishing 2 Normal Monsters from your Graveyard.', [move(pick(GY, 'mine', NORMAL, { n: 2 }), 'banished', cost), summon({ ...SELF, from: ['hand'] })],
      { from: ['hand'], ...MAIN, boardNeeds: [{ pile: GY, min: 3, exactly: true, filter: NORMAL }] }),
    effect('Once per turn: You can select and Special Summon 1 Level 4 or lower Normal Monster from your Graveyard.', [summon(pick(GY, 'mine', { ...NORMAL, levelMax: 4 }, { target: true }))], { ...once(1), ...MAIN })] },
  'Green Duston': duston('The controller targets 1 Spell/Trap Card they control; return that target to the hand.', (side) => move(pick('spelltraps', side, CARD, { target: true, ...(side === 'theirs' ? { theirChoice: true } : {}) }), 'hand')),
  'Yellow Duston': duston('The controller targets 1 monster in their Graveyard; shuffle that target into the Deck.', (side) => move(pick(GY, side, M, { target: true, ...(side === 'theirs' ? { theirChoice: true } : {}) }), 'deck')),
  'Naturia Ladybug': some(['During your Main Phase, you can Tribute this card', 'It gains 1000 ATK until'], [effect('During your Main Phase: You can Tribute this card to select 1 face-up "Naturia" monster you control. It gains 1000 ATK until the End Phase.', [
    move(SELF, GY, tribute), stats(target('mine', { named: 'Naturia' }, { notSelf: true }), 1000, 0, 'turn')], { ...MAIN, boardNeeds: [{ side: 'mine', min: 2, filter: { ...UP, named: 'Naturia' } }] })]),
  'Assault Overload': { effects: [spell('Tribute 1 "/Assault Mode" monster. Inflict damage to both players equal to its Level x 200.', [
    move(pick('monsters', 'mine', { ...M, named: '/Assault Mode' }), GY, tribute), ...['opponent', 'me'].map((who) => lp(who, 0, { levelTimes: -200, say: `${who === 'me' ? 'Take' : 'Inflict'} damage equal to its Level x 200` }))])] },
  'Genex Ally Duradark': some(['Once per turn, during your Main Phase, you can target 1', 'This card cannot attack the turn'], [effect('Once per turn, during your Main Phase: You can select 1 face-up Attack Position monster your opponent controls with the same Attribute as this card, and destroy it. This card cannot attack this turn.', [
    choose(SELF), destroy(target('theirs', { attackPosition: true }, { attributeOfLast: true })), { do: 'selfNoAttack' }], { ...once(), ...MAIN })]),
  'Eliminating the League': { effects: [spell("Discard 1 Spell, then target 1 face-up monster your opponent controls; destroy it, then look at your opponent's hand and send all cards in it with the same name to the GY.", [
    move(pick('hand', 'mine', { kind: 'spell' }), GY, discard), destroy(target('theirs')), move(all('hand', 'theirs', CARD, { nameOfLast: true, look: true }), GY, { ifDone: true, say: "Look at your opponent's hand and send all cards with the same name to the graveyard" })])] },
  'Crevice Into the Different Dimension': { effects: [spell('Declare 1 Attribute and select a total of 2 monsters with that Attribute from the Graveyards. Banish them.', [
    { do: 'declare', what: 'attribute', any: true }, move(pick(GY, 'either', { ...M, attribute: DECLARED }, { n: 2, target: true }), 'banished')])] },
  'Urgent Synthesis': { effects: [spell('Return 1 "Iron Core of Koa\'ki Meiru" from your Graveyard to the Deck. Special Summon 1 Level 4 or lower "Koa\'ki Meiru" monster from your hand or your Graveyard.', [
    move(pick(GY, 'mine', { ...CARD, names: ["Iron Core of Koa'ki Meiru"] }), 'deck'), summon(pick(['hand', GY], 'mine', { ...M, named: "Koa'ki Meiru", levelMax: 4 }), null, { ifDone: true })], { boardNeeds: [{ pile: GY, min: 1, filter: { ...CARD, names: ["Iron Core of Koa'ki Meiru"] } }] })] },
  'Falling Current': { effects: [spell('Target 1 face-up monster you control and declare a Level between 1 and 3; it becomes that Level.', [{ do: 'level', pick: target('mine', { levelMin: 1 }), choose: 3, set: 1 }])] },
  'Inzektor Ant': some('Once per turn: You can equip 1 "Inzektor" monster', inzektor),
  'Inzektor Earwig': some(['Once per turn: You can equip 1 "Inzektor" monster', 'When this card is sent to the Graveyard while equipped'], [effect('When this card is sent to the Graveyard while equipped to a monster: That monster gains 1000 ATK, until the End Phase.', [
    stats(battled(UP), 1000, 0, 'turn')], { from: [GY], whenText: 'when this card is sent to the Graveyard while equipped to a monster', noResponse: true }), ...[inzektor].flat()]),
  'Butterspy Protection': { effects: [spell('Target 1 face-up Attack Position monster on the field; change it to face-up Defense Position, also any damage you take for the rest of this turn is halved.', [
    { do: 'position', pick: target('either', { attackPosition: true }), to: 'defense' }, { do: 'lockSelf', kind: 'halfDamageMine', say: 'Any damage you take this turn is halved' }])] },
  'Wonder Clover': { effects: [spell('Send 1 Level 4 Plant monster from your hand to the Graveyard and select 1 face-up monster you control. This turn, it can attack twice, but other monsters you control cannot attack.', [
    move(pick('hand', 'mine', { ...M, race: 'Plant', level: 4 }), GY, cost), { do: 'attackTwice', pick: target('mine') }, { do: 'turnLock', kind: 'onlyAttacker', about: 'last', say: 'Only that monster can attack this turn' }],
  { timing: { turn: 'mine', phases: ['main1'] }, boardNeeds: [{ side: 'mine', min: 1, filter: UP }] })] },
  'Return Soul': { effects: [spell("Activate only during the End Phase. You can return up to 3 monsters destroyed this turn from the Graveyard to their owners' Decks.", [
    move(pick(GY, 'either', { ...M, destroyedNow: true }, { n: 3, upTo: true }), 'deck')], { timing: { turn: null, phases: ['end'] } })] },
  'Vertical Landing': some(['Tribute any number of WIND monsters', 'You can only activate 1 "Vertical Landing"'], [spell('Tribute any number of WIND monsters, except Tokens; Special Summon an equal number of "Mecha Phantom Beast Tokens" (Machine/WIND/Level 3/ATK 0/DEF 0).', [
    move(pick('monsters', 'mine', { ...M, attribute: 'WIND', notFrame: 'token' }, { n: MANY, upTo: true }), GY, tribute), { do: 'token', n: MOVED_N, asMany: true, ifDone: true, say: 'Special Summon a "Mecha Phantom Beast Token" for each monster Tributed', side: 'mine', token: { name: 'Mecha Phantom Beast Token', race: 'Machine', attribute: 'WIND', level: 3, atk: 0, def: 0 }, position: null }], hard())]),
  'Mirage Tube': { effects: [spell('Activate only when a face-up monster you control is selected as an attack target. Inflict 1000 damage to your opponent.', [lp('opponent', -1000)], { whenText: 'when a face-up monster you control is selected as an attack target' })] },
};
