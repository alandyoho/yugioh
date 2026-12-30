// The next 1,000 most-viewed cards: ones the existing steps can carry out.
import { SELF, pick, target, battled, move, summon, stats, effect, spell, some, once, hard } from './kit.js';

const M = { kind: 'monster' };
const UP = { ...M, faceUp: true };
const CARD = { kind: 'card' };
const GY = 'graveyard';
const FIELD = ['monsters', 'spelltraps'];
const ZERO = { set: { atk: 0 } };
const stuck = (p) => ({ do: 'mark', pick: p, sameTarget: true, set: { noPosition: true }, say: "It can't change its battle position" });
const inGrave = { ...SELF, from: [GY] };

export default {
  'Penalty Game!': some(['Your opponent cannot draw', 'Your opponent cannot activate Spell/Trap'], [
    spell('When your opponent has 4 cards in their hand: Your opponent cannot draw during their next Draw Phase.', [{ do: 'skipDraw', theirs: true }], { handNeeds: { theirs: 4, exactly: true }, choice: 'penalty' }),
    spell('When your opponent has 4 cards in their hand: Your opponent cannot activate Spell/Trap Cards this turn.', [
      { do: 'turnLock', kind: 'noSpellTrap', theirs: true, say: "Your opponent can't activate Spells or Traps this turn" }], { handNeeds: { theirs: 4, exactly: true }, choice: 'penalty' })]),
  'Spellbook Library of the Crescent': some('If you have no "Spellbook" Spell Cards', [spell('If you have no "Spellbook" Spell Cards in your Graveyard: Reveal 3 "Spellbook" Spell Cards with different names from your Deck, your opponent randomly adds 1 of them to your hand, and shuffle the rest back into your Deck.', [
    { do: 'revealPick', pick: pick('deck', 'mine', { kind: 'spell', named: 'Spellbook' }, { n: 3, differentNames: true }), chooser: 'random', rest: 'deck', say: 'Reveal 3 "Spellbook" Spells with different names: 1 at random goes to your hand' }],
  { ...hard(), boardNeeds: [{ pile: GY, none: true, filter: { kind: 'spell', named: 'Spellbook' } }] })]),
  'Brotherhood of the Fire Fist - Buffalo': some('If this card is in your Graveyard', [effect('If this card is in your Graveyard: You can send a total of 2 "Fire Fist" / "Fire Formation" cards from your hand and/or face-up on your side of the field to the Graveyard; Special Summon this card from your Graveyard.', [
    move(pick(['hand', ...FIELD], 'mine', { ...CARD, faceUp: true, anyOf: [{ named: 'Fire Fist' }, { named: 'Fire Formation' }] }, { n: 2 }), GY, { cost: true }), summon(inGrave)], { ...hard(), from: [GY] })]),
  'Brotherhood of the Fire Fist - Dragon': some(['Once per turn, if you activate a "Fire Formation"', 'Once per turn: You can send 2 face-up'], [effect('Once per turn, if you activate a "Fire Formation" Spell/Trap Card: You can Set 1 "Fire Formation" Trap directly from your Deck.', [
    { do: 'placeSpell', set: true, pick: pick('deck', 'mine', { kind: 'trap', named: 'Fire Formation' }), say: 'Set 1 "Fire Formation" Trap from your Deck' }], { whenText: 'if you activate a "Fire Formation" Spell/Trap Card', ...once(0) }), effect('Once per turn: You can send 2 face-up "Fire Formation" Spells/Traps you control to the GY, then target 1 "Fire Fist" monster in your GY, except "Brotherhood of the Fire Fist - Dragon"; Special Summon that target.', [
    move(pick('spelltraps', 'mine', { kind: 'spelltrap', faceUp: true, named: 'Fire Formation' }, { n: 2 }), GY, { cost: true }),
    summon(pick(GY, 'mine', { ...M, named: 'Fire Fist', except: 'Brotherhood of the Fire Fist - Dragon' }, { target: true }))], once(1))]),
  'Ghostrick Yuki-onna': some('When this card is destroyed by battle', [effect('When this card is destroyed by battle and sent to the Graveyard: You can change the monster that destroyed it to face-down Defense Position, and if you do, it cannot change its battle position.', [
    { do: 'position', pick: battled(UP), to: 'set' }, stuck(battled(M))],
  { from: [GY], trigger: 'graveyard', fromField: true, cause: 'battle' })]),
  'Box of Friends': some('If this card is destroyed and sent to the GY', [effect('If this card is destroyed and sent to the GY: You can Special Summon from your Deck, 2 Normal Monsters with different names whose ATK or DEF is 0, in face-up Defense Position, but they cannot be used as Synchro Material, also they are destroyed during your next End Phase.', [
    summon(pick('deck', 'mine', { ...M, frame: 'normal', anyOf: [{ atkMax: 0 }, { defMax: 0 }] }, { n: 2, differentNames: true }), 'defense', { noSynchroMaterial: true, endPhase: 'destroy', endPhaseTurn: 'yourNext' })],
  { ...hard(), from: [GY], trigger: 'graveyard', destroyed: true })]),
  // The targeted monster is kept as if it were a cost (paid), so its Level is the one matched, not the banished monster's.
  'Archfiend Palabyrinth': some('You can target 1 "Archfiend" monster', [spell('You can target 1 "Archfiend" monster you control; banish 1 other Fiend-Type monster you control, and if you do, Special Summon from your hand, Deck, or Graveyard, 1 "Archfiend" monster with same Level as the targeted monster.', [
    { do: 'choose', pick: target('mine', { named: 'Archfiend' }), cost: true }, move(pick('monsters', 'mine', { ...UP, race: 'Fiend' }, { notLast: true }), 'banished'),
    summon(pick(['hand', 'deck', GY], 'mine', { ...M, named: 'Archfiend' }, { sameLevelAsLast: true, paid: true }), null, { ifDone: true })], hard())]),
  'Reptilianne Medusa': some(['Send 1 card from your hand', 'The ATK of the selected monster becomes 0'], [effect('Send 1 card from your hand to the Graveyard and select 1 face-up monster your opponent controls. The ATK of the selected monster becomes 0, and it cannot change its battle position.', [
    move(pick('hand', 'mine', CARD), GY, { cost: true }), stats(target('theirs'), 0, 0, null, ZERO), stuck(pick('monsters', 'theirs', UP))])]),
  'Reptilianne Gorgon': some('At the end of the Damage Step, if this card attacked', [effect('If this card attacks a monster, after damage calculation: The ATK of that monster becomes 0, also it cannot change its battle position.', [
    stats(battled(UP), 0, 0, null, ZERO), stuck(battled(M))], { trigger: 'battled', attacker: true })]),
  Wattwoodpecker: some('Any monster that battles with this card', [effect('Any monster that battles with this card cannot change its battle position.', [
    { do: 'mark', pick: battled(M), set: { noPosition: true }, say: "The monster it battled can't change its battle position" }], { trigger: 'battled', noResponse: true })]),
  'The League of Uniform Nomenclature': { effects: [spell('Select 1 face-up Level 2 or lower Normal Monster you control to activate this card. Special Summon as many cards as possible from your Deck with the same name as the selected monster.', [
    { do: 'choose', pick: pick('monsters', 'mine', { ...UP, frame: 'normal', levelMax: 2 }) }, summon(pick('deck', 'mine', M, { n: 5, fillZones: true, nameOfLast: true }))])] },
  'Descending Lost Star': { effects: [spell('Target 1 Synchro Monster in your Graveyard; Special Summon that target in Defense Position, but its effects are negated, its Level is reduced by 1, its DEF becomes 0, also its battle position cannot be changed.', [
    summon(pick(GY, 'mine', { ...M, frame: 'synchro' }, { target: true }), 'defense', { negateSummoned: true, levelOnSummon: -1, markOnSummon: { noPosition: true, setStats: { turn: null, def: 0 } } })])] },
  'Tricky Spell 4': { effects: [spell('Send 1 face-up "The Tricky" you control to the Graveyard; Special Summon "Tricky Tokens" in Defense Position, equal to the number of monsters your opponent controls. They cannot declare an attack.', [
    move(pick('monsters', 'mine', { ...UP, names: ['The Tricky'] }), GY),
    { do: 'token', n: 5, side: 'mine', token: { name: 'Tricky Token', race: 'Spellcaster', attribute: 'WIND', level: 5, atk: 2000, def: 1200 }, position: 'defense', asMany: true, ifDone: true, noAttack: 'Tricky Spell 4',
      upToCount: { places: [{ zone: 'monsters', side: 'theirs' }], filter: M, text: 'monsters your opponent controls', exact: true } }])] },
  'Thorn of Malice': some('If the equipped monster attacks a monster', [spell('If the equipped monster attacks a monster, after damage calculation: The attacked monster loses 600 ATK and DEF.', [
    stats(battled(UP), -600, -600)], { trigger: 'equippedBattled' })]),
  'Give and Take': { effects: [spell("Special Summon 1 monster from your Graveyard to your opponent's side of the field in Defense Position, and increase the Level of 1 monster you control by the Level of the Special Summoned monster, until the End Phase.", [
    summon(pick(GY, 'mine', M), 'defense', { toTheirs: true }), { do: 'level', pick: pick('monsters', 'mine', { ...UP, notFrame: 'xyz' }), by: 1, levelOfLast: true, untilEndPhase: true, say: "Increase the Level of 1 monster you control by that monster's Level" }])] },
};
