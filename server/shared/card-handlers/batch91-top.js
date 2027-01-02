// Unions and equips from the other side of the field, declared Types, webs and mirrors.
import { SELF, pick, target, all, battled, move, summon, destroy, effect, spell, some, once } from './kit.js';

const M = { kind: 'monster' };
const UP = { kind: 'monster', faceUp: true };
const CARD = { kind: 'card' };
const GY = 'graveyard';
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const mark = (p, set, say, more = {}) => ({ do: 'mark', pick: p, set, say, ...more });
const HOST = { ...UP, race: 'Winged Beast', named: 'Dragunity' };
const FIELD = { side: 'theirs', row: 'st', filter: { kind: 'spell', sub: 'Field', faceUp: true } };

const ice = (enough) => effect(`When this card is Summoned: Place Ice Counters equal to the number of WATER monsters you control on your opponent's face-up monsters${enough ? ', then you can destroy 1 card your opponent controls (3 or more Counters)' : ''}.`, [
  { do: 'distribute', per: { places: [{ zone: 'monsters', side: 'mine' }], filter: { ...UP, attribute: 'WATER' }, text: 'WATER monster you control' }, kind: 'Ice', pick: pick('monsters', 'theirs', UP), say: 'Place that many Ice Counters on face-up monsters your opponent controls' },
  ...(enough ? [destroy(pick(['monsters', 'spelltraps'], 'theirs', CARD), { optional: true })] : [])], {
  trigger: 'summoned', how: 'any', boardNeeds: [{ side: 'theirs', min: 1, filter: UP }, ...(enough ? [{ side: 'mine', min: 2, filter: { ...UP, attribute: 'WATER' } }] : [])] /* this card is the third */, choice: 'ice' });
const resort = (field) => spell(`When your opponent's monster declares an attack${field ? ' and they have a face-up Field Spell' : ''}: You can activate 1 "Ancient City - Rainbow Ruins" from your Deck.${field ? ' They can draw 1 card.' : ''}`, [
  { do: 'fieldSpell', pick: pick('deck', 'mine', { kind: 'spell', names: ['Ancient City - Rainbow Ruins'] }), say: 'Activate 1 "Ancient City - Rainbow Ruins" from your Deck' },
  ...(field ? [{ do: 'theirStep', theyMay: true, step: { do: 'draw', n: 1 }, say: 'Your opponent can draw 1 card' }] : [])], {
  whenText: "when an opponent's monster declares an attack", boardNeeds: [field ? { ...FIELD, min: 1 } : { ...FIELD, none: true }] });

export default {
  'Union Rider': some(['You can take control of up to 1 Union Monster', 'The Union Monster that is equipped to this card'], [
    effect("You can take control of up to 1 Union Monster that is a monster on your opponent's side of the field, and equip it to this card.", [
      { do: 'equipTo', pick: pick('monsters', 'theirs', { ...UP, sub: 'Union' }), max1: true, say: 'Equip 1 Union monster your opponent controls to this card' }], { ...MAIN, ownNeeds: { noEquipHeld: true } })]),
  'D.D. Guide': some(['When this card is Normal Summoned', "During each player's End Phase"], [
    effect('When this card is Normal Summoned: Give control of it to your opponent.', [move(SELF, 'field', { give: true, position: 'keep' })], { trigger: 'summoned', how: 'normal', noResponse: true }),
    effect("During each player's End Phase, your opponent selects 1 card from your Graveyard and removes it from play.", [
      { do: 'theirStep', step: move(pick(GY, 'theirs', CARD), 'banished'), say: 'Your opponent banishes 1 card from your graveyard' }], { trigger: 'phase', phase: 'end', turn: 'both', noResponse: true, boardNeeds: [{ pile: GY, min: 1, filter: CARD }] })]),
  'Dragunity Javelin': some('If this face-up card is destroyed while in the Monster Card Zone', [
    effect('If this face-up card is destroyed while in the Monster Card Zone: You can equip it to 1 face-up Winged Beast-Type "Dragunity" monster you control.', [
      { do: 'equipSelf', pick: pick('monsters', 'mine', HOST), fromZones: [GY] }], { from: [GY], trigger: 'graveyard', fromField: true, destroyed: true, fromMonsters: true, boardNeeds: [{ side: 'mine', min: 1, filter: HOST }] }),
    // Macro Cosmos and the like: it would be banished, not sent to the Graveyard.
    effect('If this face-up card is destroyed while in the Monster Card Zone, and would be banished: You can equip it to 1 face-up Winged Beast-Type "Dragunity" monster you control.', [
      { do: 'equipSelf', pick: pick('monsters', 'mine', HOST), fromZones: ['banished'] }], { from: ['banished'], trigger: 'banished', destroyed: true, fromMonsters: true, boardNeeds: [{ side: 'mine', min: 1, filter: HOST }] })]),
  'Enlightenment': some(['You cannot Summon the turn you activate this card', 'Activate at the end of the Damage Step', 'That monster can attack again'], [
    spell("If a Spellcaster-Type monster you control attacked and destroyed an opponent's monster by battle: That monster can attack again. You cannot Summon this turn.", [
      { do: 'attackTwice', pick: battled(UP), say: 'That monster can attack again' },
      { do: 'turnLock', kind: 'noSummon', say: "You can't Summon monsters this turn" }], { whenText: "when a Spellcaster monster you control destroys an opponent's monster by battle", timing: { turn: 'mine', phases: ['battle'] } })]),
  "Shien's Advisor": some('If this card is Normal Summoned while you control', [
    effect('If this card is Normal Summoned while you control a "Six Samurai" monster: Declare 1 Monster Type; while this card is face-up on the field, monsters with that Type cannot declare an attack or be Special Summoned.', [
      { do: 'declare', what: 'race', any: true }, { do: 'keepDeclared', what: 'race' }], { trigger: 'summoned', how: 'normal', noResponse: true, boardNeeds: [{ side: 'mine', min: 1, other: true, filter: { ...UP, named: 'Six Samurai' } }] })]),
  'Xyz Revenge Shuffle': some('When a face-up Xyz Monster you control is targeted', [
    spell('When a face-up Xyz Monster you control is targeted for an attack: Target 1 Xyz Monster in your Graveyard; return the attack target to the Extra Deck, then Special Summon this card\'s target, and if you do, attach this card to it.', [
      { do: 'choose', pick: pick(GY, 'mine', { ...M, frame: 'xyz' }, { target: true }) }, move(battled(UP), 'deck', { say: 'Return the attacked Xyz Monster to the Extra Deck' }),
      summon(pick(GY, 'mine', { ...M, frame: 'xyz' }), null, { sameTarget: true, ifDone: true }), { do: 'attachThis', ifDone: true, say: 'Attach this card to it as Xyz Material' }], { whenText: 'when a face-up Xyz monster you control is targeted for an attack' })]),
  'Snowman Creator': some('When this card is Summoned', [ice(true), ice(false)]),
  'Perditious Puppeteer': some(['Once per turn: You can discard 1 card; gain control', 'These monsters cannot activate their effects'], [
    effect('Once per turn: You can discard 1 card; gain control of all face-up Level 3 or lower monsters your opponent controls, until the End Phase. They cannot be Tributed or used as Synchro Material.', [
      move(pick('hand', 'mine', CARD), GY, { cost: true, discard: true }),
      mark(all('monsters', 'theirs', { ...UP, levelMin: 1, levelMax: 3 }), { noTributeTurn: 'turn', noSynchroTurn: 'turn', puppetTurn: 'turn' }, "They can't be Tributed, used as Synchro Material or use their effects this turn"),
      move(all('monsters', 'theirs', { ...UP, levelMin: 1, levelMax: 3 }), 'field', { control: true, untilEndPhase: true, position: 'keep' })], { ...once(), ...MAIN, boardNeeds: [{ side: 'theirs', min: 1, filter: { ...UP, levelMin: 1, levelMax: 3 } }] })]),
  'Variable Form': some(['Target 2 face-up "Inzektor"', 'Target 1 "Inzektor" monster you control that is an Equip Card'], [
    effect('Once per turn: Target 2 face-up "Inzektor" monsters you control; equip one to the other.', [
      { do: 'choose', pick: target('mine', { named: 'Inzektor' }) }, { do: 'equipTo', onLast: true, pick: pick('monsters', 'mine', { ...UP, named: 'Inzektor' }, { notLast: true }), say: 'Equip 1 other "Inzektor" monster you control to it' }], { ...once(), from: ['spelltraps'], boardNeeds: [{ side: 'mine', min: 2, filter: { ...UP, named: 'Inzektor' } }] }),
    effect('Once per turn: Target 1 "Inzektor" monster you control that is an Equip Card; Special Summon it in face-up Defense Position.', [
      summon(pick('spelltraps', 'mine', { ...M, named: 'Inzektor', markedAs: 'equipMonster' }, { target: true }), 'defense')], { ...once(), from: ['spelltraps'] })]),
  'Bujin Regalia - The Mirror': some('At the start of your Main Phase 1', [
    spell("At the start of your Main Phase 1, if your opponent controls more monsters than you do and you control a Beast-Warrior-Type \"Bujin\" monster: Until the end of your opponent's next turn, Spell/Trap Cards and their effects cannot be activated.", [
      { do: 'lockBoth', kind: 'noSpellTrap', turns: [0, 1], extra: { activateOnly: true }, say: "Until the end of your opponent's next turn, Spells and Traps can't be activated" }], {
      ownNeeds: { startOfMain: true }, timing: { turn: 'mine', phases: ['main1'] }, boardNeeds: [{ more: true }, { side: 'mine', min: 1, filter: { ...UP, race: 'Beast-Warrior', named: 'Bujin' } }] })]),
  'Last Resort': some(["When your opponent's monster declares an attack", 'If your opponent had an active Field Spell'], [resort(true), resort(false)]),
};
