// Names, Types and Attributes that change for a turn, turn-long locks, and effects after a battle.
import { SELF, pick, target, all, battled, move, summon, destroy, stats, lp, effect, spell, once, hard, some, MANY } from './kit.js';

const M = { kind: 'monster' };
const UP = { kind: 'monster', faceUp: true };
const CARD = { kind: 'card' };
const GY = 'graveyard';
const cost = { cost: true };
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const ANY = { timing: { turn: null } };
const battling = { from: ['monsters'], side: 'mine', filter: {}, n: 1, all: false, upTo: false, battling: true };
const choose = (p, more = {}) => ({ do: 'choose', pick: p, ...more });
const mark = (p, set, say, more = {}) => ({ do: 'mark', ...(p === 'self' ? { self: true } : { pick: p }), set, say, ...more });
const declare = (what) => ({ do: 'declare', what, any: true });
const discard = move(pick('hand', 'mine', CARD), GY, { cost: true, discard: true });
const lock = (kind, say, more = {}) => ({ do: 'turnLock', kind, say, ...more });
const control = (side, filter, min = 1) => ({ side, min, filter });
// Until the End Phase: a name (rules.js takes card.nameAs off then), or a Type or Attribute
// (card.kindNow while card.kindTurn is this turn: lasting-rules.js).
const named = (p, name, say, more) => mark(p, { nameAs: name, nameAsTurn: 'turn' }, say, more);
const kindly = (p, kindNow, say, forTurn = true) => mark(p, { kindNow, ...(forTurn ? { kindTurn: 'turn' } : {}) }, say);
const symphonic = (what, word) => ({ effects: [
  effect(`Once per turn: You can declare 1 ${word}, then select 1 face-up "Symphonic Warrior" monster on the field; it becomes that ${word}.`, [
    declare(what), kindly(pick('monsters', 'either', { ...UP, named: 'Symphonic Warrior' }), { [what]: 'declared' }, `It becomes the declared ${word}`, false)], { ...once(1), ...MAIN }),
  effect(`You can declare 1 ${word} and banish this card from your Graveyard; select 1 face-up "Symphonic Warrior" monster you control, and it becomes that ${word}.`, [
    move({ ...SELF, from: [GY] }, 'banished', cost), declare(what), kindly(pick('monsters', 'mine', { ...UP, named: 'Symphonic Warrior' }), { [what]: 'declared' }, `It becomes the declared ${word}`, false)], { from: [GY], ...MAIN })] });
// "during the End Phase of the 5th turn after the attack" is the other player's turn; "the 5th End Phase after the attack"
// counts this turn's own.
const doomed = (text, whose, nth) => ({ effects: [effect(text, [choose(battled()), { do: 'later', at: 'end', whose, nth, kind: 'destroy', say: 'Destroy it in the 5th End Phase' }], { trigger: 'battled', attacker: true })] });

export default {
  // ---- names, Types and Attributes for now ----
  'Genex Spare': { effects: [effect('Once per turn, if you control another "Genex" monster: You can make this card\'s name "Genex Controller" until the End Phase.', [
    named('self', 'Genex Controller', 'This card\'s name becomes "Genex Controller" until the End Phase')], { boardNeeds: [{ ...control('mine', { ...UP, named: 'Genex' }), other: true }], ...once(), ...MAIN })] },
  'Genex Ally Remote': { effects: [effect('Once per turn: You can select 1 face-up Tuner monster on the field; its name is treated as "Genex Controller" until the End Phase.', [
    named(pick('monsters', 'either', { ...UP, sub: 'Tuner' }), 'Genex Controller', 'Its name is treated as "Genex Controller" until the End Phase')], { ...once(), ...MAIN })] },
  'Genex Recycled': { effects: [effect('Once per turn: You can select 1 "Genex" monster in your Graveyard; until the End Phase, this card\'s name is treated as that monster\'s name.', [
    choose(pick(GY, 'mine', { ...M, named: 'Genex' }, { target: true })), named('self', 'nameOfLast', "This card takes that monster's name until the End Phase")], { ...once(), ...MAIN })] },
  'Hero Mask': { effects: [spell('Target 1 face-up monster you control; send 1 "Elemental HERO" monster from your Deck to the Graveyard, and if you do, that target\'s name becomes the sent monster\'s name, until the End Phase.', [
    move(pick('deck', 'mine', { ...M, named: 'Elemental HERO' }), GY), named(pick('monsters', 'mine', UP), 'nameOfLast', "1 face-up monster you control takes the sent monster's name until the End Phase", { ifDone: true })], { boardNeeds: [control('mine', UP)] })] },
  'Genex Ally Changer': { effects: [effect('Once per turn: You can declare 1 Attribute, then select 1 face-up monster on the field; it becomes that Attribute until the End Phase.', [
    declare('attribute'), kindly(pick('monsters', 'either', UP), { attribute: 'declared' }, 'It becomes the declared Attribute until the End Phase')], { ...once(), ...MAIN })] },
  'Genex Ally Chemistrer': { effects: [effect("During either player's turn: You can declare 1 Attribute and discard this card, then select 1 face-up \"Genex\" monster you control; it becomes that Attribute.", [
    move({ ...SELF, from: ['hand'] }, GY, { cost: true, discard: true }), declare('attribute'), kindly(pick('monsters', 'mine', { ...UP, named: 'Genex' }, { target: true }), { attribute: 'declared' }, 'It becomes the declared Attribute', false)],
  { from: ['hand'], boardNeeds: [control('mine', { ...UP, named: 'Genex' })], ...ANY })] },
  'Symphonic Warrior Piaano': symphonic('race', 'Type'),
  'Symphonic Warrior Drumss': symphonic('attribute', 'Attribute'),
  Darklon: { effects: [effect('When this card is Normal Summoned: You can have all face-up monsters you currently control gain 1 Level and become DARK, until the End Phase.', [
    { do: 'level', pick: all('monsters', 'mine', UP), by: 1, untilEndPhase: true }, kindly(all('monsters', 'mine', UP), { attribute: 'DARK' }, 'They become DARK until the End Phase')], { trigger: 'summoned', how: 'normal' })] },
  'Natural Tune': { effects: [spell('Select 1 face-up Level 4 or lower Normal Monster you control; it is treated as a Tuner monster while it is face-up on the field.', [
    mark(pick('monsters', 'mine', { ...UP, frame: 'normal', levelMax: 4 }), { tunerNow: true }, 'It is treated as a Tuner monster while face-up')])] },
  'Photon Satellite': { effects: [effect('Once per turn: You can target 1 other "Photon" monster you control; the Levels of both that monster and this card become the combined current Levels of those 2 monsters.', [
    { do: 'level', combine: 'withSelf', pick: target('mine', { ...UP, named: 'Photon', levelMin: 1, other: true }), say: 'Both Levels become the 2 Levels added together' }], { ...once(), ...MAIN })] },
  'Tannhauser Gate': { effects: [spell('Target 2 monsters you control of the same Type with 1000 or less ATK; both monsters\' Levels become the combined Levels of those 2 monsters.', [
    { do: 'level', combine: 'picks', pick: target('mine', { ...UP, atkMax: 1000, levelMin: 1 }, { n: 2, sameRace: true }), say: 'Both Levels become the 2 Levels added together' }])] },

  // ---- for this turn ----
  'Cold Feet': { effects: [spell('You cannot activate, Set, or use the effects of any Spell/Trap Cards this turn.', [lock('noSpellTrapMine', "You can't activate or Set Spell or Trap Cards this turn")])] },
  'Ritual Buster': { effects: [spell('When a Ritual Monster is Ritual Summoned: Your opponent cannot activate any Spell or Trap Cards or use their effects until your next Standby Phase.', [
    lock('noSpellTrapMine', "Your opponent can't activate Spell or Trap Cards until your next Standby Phase", { theirs: true, turns: [0, 1], extra: { activateOnly: true } })], { trigger: 'otherSummoned', watched: { how: ['ritual'], filter: M } })] },
  "Landoise's Luminous Moss": { effects: [spell('Activate only if you control a face-up "Naturia" monster: Your opponent\'s Effect Monsters cannot activate their effects this turn.', [
    lock('noMonsterEffects', "Your opponent's monsters can't activate their effects this turn", { theirs: true })], { boardNeeds: [control('mine', { ...UP, named: 'Naturia' })] })] },
  'Calming Magic': { effects: [spell('At the start of Main Phase 1: Neither player can Summon monsters during the Main Phases and Battle Phase of this turn.', [
    { do: 'lockBoth', kind: 'noSummon', turns: [0], extra: { foe: true, notEnd: true }, say: 'Neither player can Summon monsters this turn, until the End Phase' }], { ownNeeds: { startOfMain: true }, timing: { turn: 'mine', phases: ['main1'] } })] },
  'Rapid Warrior': { effects: [effect('During your Main Phase 1: You can activate this effect; this card can attack your opponent directly this turn, but other monsters cannot attack this turn.', [
    { do: 'attackDirect', pick: SELF }, lock('onlyAttacker', 'Only this card can attack this turn', { about: 'self' })], { timing: { turn: 'mine', phases: ['main1'] } })] },
  'Linear Accelerator Cannon': { effects: [spell('Tribute 1 monster; inflict damage to your opponent equal to half its original ATK. You cannot activate any other Spell Cards this turn.', [
    move(pick('monsters', 'mine', M), GY, { cost: true, tribute: true }), lp('opponent', 1, { equalTo: 'atk', original: true, half: true, sign: -1, say: "Inflict damage equal to half the Tributed monster's original ATK" }), lock('noSpells', "You can't activate other Spell Cards this turn")])] },
  'Damage Diet': { effects: [
    spell('Halve all damage you take this turn.', [{ do: 'lockSelf', kind: 'halfDamageMine', say: 'Any damage you take this turn is halved' }], ANY),
    effect('You can banish this card from your Graveyard; halve all effect damage you take this turn.', [move({ ...SELF, from: [GY] }, 'banished', cost), { do: 'lockSelf', kind: 'halfEffectMine', say: 'Any effect damage you take this turn is halved' }], { from: [GY], ...ANY })] },
  Overwind: { effects: [spell('Target 1 face-up "Wind-Up" monster you control; its ATK and DEF are doubled, and it returns to the hand during the End Phase.', [
    stats(target('mine', { ...UP, named: 'Wind-Up' }), 0, 0, null, { set: { atk: 'double', def: 'double' }, say: 'Double its ATK and DEF' }), { do: 'later', at: 'end', thisTurn: true, kind: 'toHand', say: 'Return it to the hand during the End Phase' }], hard(0))] },
  'March Towards Ragnarok': { effects: [spell('Target 1 "Aesir" monster you control; until the end of this turn, its effects are negated, also it is unaffected by the effects of other Spells/Traps.', [
    { do: 'negate', pick: target('mine', { ...UP, named: 'Aesir' }), untilEndOfTurn: true }, { do: 'unaffected', pick: target('mine', { ...UP, named: 'Aesir' }), kinds: ['spell', 'trap'], sameTarget: true }])] },

  // ---- after a battle ----
  'Ally of Justice Unknown Crusher': { effects: [effect('When this card battles a LIGHT monster: Banish that monster after damage calculation.', [move(battled({ ...M, attribute: 'LIGHT' }), 'banished')], { trigger: 'battled', foeAttribute: 'LIGHT' })] },
  'Ally of Justice Nullfier': { effects: [effect('A LIGHT monster that has battled this card has its effects negated.', [{ do: 'negate', pick: battled({ ...UP, attribute: 'LIGHT' }) }], { trigger: 'battled', foeAttribute: 'LIGHT' })] },
  'Rai Rider': { effects: [effect("If this card battles an opponent's monster: That monster cannot attack while it is face-up on the field.", [
    mark(battled(UP), { cannotAttack: true }, "It can't attack while it is face-up on the field")], { trigger: 'battled' })] },
  'Light Laser': { effects: [spell('At the end of the Damage Step, if the equipped monster battled a monster: Banish that monster.', [move(battled(), 'banished')], { trigger: 'equippedBattled', eitherRole: true })] },
  'Zone Eater': doomed('A monster attacked by this card is destroyed during the End Phase of the 5th turn after the attack.', 'theirs', 3),
  'Swordsman from a Distant Land': doomed("If this card attacked an opponent's monster, after damage calculation: Destroy that monster during the 5th End Phase after the attack.", 'mine', 2),

  // ---- attacks ----
  'Depth Amulet': some(["When your opponent's monster declares"], [spell("When an opponent's monster declares an attack: You can discard 1 card; negate the attack.", [discard, { do: 'negateAttack' }], { trigger: 'attackDeclared' })]),
  'Slip of Fortune': { effects: [spell("When an opponent's monster declares an attack targeting a monster: Negate the attack, and banish the attack target until the next Standby Phase.", [
    { do: 'negateAttack' }, move(battling, 'banished', { comesBack: { when: 'standby' } })], { trigger: 'attackDeclared', onYourMonster: true })] },
  'Meklord Factory': { effects: [spell('When a "Meklord" monster you control is targeted for an attack: Target 1 "Meklord Army" monster in your Graveyard; add it to your hand, then destroy the attack target.', [
    move(pick(GY, 'mine', { ...M, named: 'Meklord Army' }, { target: true }), 'hand'), destroy({ ...battling, filter: { ...M, named: 'Meklord' } }, { say: 'Destroy the attacked monster' })], { trigger: 'attackDeclared', onYourMonster: true, onTheirMonster: { ...M, named: 'Meklord' } })] },
  'Vylon Sigma': some(['When this card declares an attack, if it is the only monster'], [effect('When this card declares an attack, if it is the only monster you control: You can equip 1 Equip Spell Card from your Deck to this card.', [
    { do: 'equipHere', pick: pick('deck', 'mine', { kind: 'spell', sub: 'Equip' }), say: 'Equip 1 Equip Spell Card from your Deck to this card' }], { trigger: 'attacks', boardNeeds: [{ side: 'mine', exactly: true, min: 1, filter: M }] })]),

  // ---- moves ----
  'Space Cyclone': { effects: [spell('Detach 1 Xyz Material from a monster on the field.', [{ do: 'detach', n: 1, pick: pick('monsters', 'either', { ...UP, frame: 'xyz', hasMaterial: true }) }])] },
  'Psychic Trigger': { effects: [spell("Activate only while your LP is lower than your opponent's: Banish 2 Psychic monsters from your Graveyard, and draw 2 cards.", [
    move(pick(GY, 'mine', { ...M, race: 'Psychic' }, { n: 2, target: true }), 'banished'), { do: 'draw', n: 2, ifDone: true }], { boardNeeds: [{ lpLower: true }, { pile: GY, min: 2, filter: { ...M, race: 'Psychic' } }] })] },
  'Vylon Polytope': { effects: [spell('Target any number of "Vylon" Monster Cards you control that are Equip Cards; Special Summon them in Defense Position, but banish them when they leave the field.', [
    summon(pick('spelltraps', 'mine', { ...UP, named: 'Vylon' }, { n: MANY, upTo: true, target: true }), 'defense', { banishOnLeave: true })])] },
  Snapdragon: { effects: [effect("When this card is sent to the Graveyard: Banish 1 random card from your opponent's hand, until the End Phase.", [
    move(pick('hand', 'theirs', CARD, { random: true }), 'banished'), { do: 'later', at: 'end', thisTurn: true, kind: 'toHand', say: 'It returns to the hand during the End Phase' }], { from: [GY], trigger: 'graveyard', ...hard(0) })] },
  Avalon: { effects: [spell('Target 5 "Noble Knight" monsters in your Graveyard, including an "Artorigus" and a "Laundsallyn" monster; banish them, and if you do, destroy all cards on the field.', [
    move(pick(GY, 'mine', { ...M, named: 'Artorigus' }, { target: true }), 'banished'), move(pick(GY, 'mine', { ...M, named: 'Laundsallyn' }, { target: true }), 'banished'),
    move(pick(GY, 'mine', { ...M, named: 'Noble Knight' }, { n: 3, target: true }), 'banished'), destroy(all(['monsters', 'spelltraps'], 'either', CARD), { ifDone: true })],
  { boardNeeds: [{ pile: GY, min: 5, filter: { ...M, named: 'Noble Knight' } }, { pile: GY, min: 1, filter: { ...M, named: 'Artorigus' } }, { pile: GY, min: 1, filter: { ...M, named: 'Laundsallyn' } }] })] },
};
