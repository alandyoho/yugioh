// Monsters Set as Spells, equips that let a monster attack again, and effects that answer a moment in the duel.
import { SELF, pick, target, all, move, summon, destroy, stats, lp, effect, spell, some, once } from './kit.js';

const CARD = { kind: 'card' };
const M = { kind: 'monster' };
const UP = { kind: 'monster', faceUp: true };
const GY = 'graveyard';
const FIELD = ['monsters', 'spelltraps'];
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const cost = { cost: true };
const HOST = { equipped: true, from: ['monsters'], side: 'either', filter: M, n: 1, all: false, upTo: false };
const BACK = { ...SELF, from: [GY] };
const SET_AS_SPELL = effect('You can Set this card from your hand to your Spell & Trap Zone as a Spell.', [move({ ...SELF, from: ['hand'] }, 'spelltraps')], { from: ['hand'], ...MAIN });
// "During the End Phase, if this Set card in your Spell & Trap Zone was destroyed by an opponent's card effect this turn"
const LOST_SET = { from: [GY], trigger: 'phase', phase: 'end', turn: 'both', noResponse: true, left: { to: GY, from: 'spelltraps', set: true, destroyed: true, byOpponent: true } };
const fate = (n, text, step) => spell(`Banish ${n} "Spellbook" Spell Card${n > 1 ? 's' : ''} from your Graveyard: ${text}`, [
  move(pick(GY, 'mine', { kind: 'spell', named: 'Spellbook' }, { n, notSelf: true }), 'banished', cost), step], {
  limit: { hard: true, per: 'turn', shared: 'activate', index: 0 }, choice: 'fate', boardNeeds: [{ side: 'mine', min: 1, filter: { ...UP, race: 'Spellcaster' } }] });

export default {
  'Silver Sentinel': { effects: [SET_AS_SPELL,
    effect("During the End Phase, if this Set card in your Spell & Trap Zone was destroyed by an opponent's card effect and sent to the Graveyard this turn: Special Summon this card, and if you do, destroy 1 card your opponent controls (if any).", [
      summon(BACK), destroy(pick(FIELD, 'theirs', CARD, { target: true }), { ifDone: true, optional: true })], LOST_SET)] },
  'Toy Magician': { effects: [SET_AS_SPELL,
    effect("During the End Phase, if this Set card in your Spell & Trap Zone was destroyed by an opponent's card effect and sent to the Graveyard this turn: Special Summon this card.", [summon(BACK)], LOST_SET),
    effect('If this card is Flip Summoned: Destroy Spells and Traps on the field, equal to the number of "Toy Magicians" on the field.', [
      destroy(pick('spelltraps', 'either', CARD, { countOf: { zone: 'monsters', side: 'either', filter: { ...UP, names: ['Toy Magician'] }, text: '"Toy Magicians" on the field' } }))], { trigger: 'summoned', how: 'flip', noResponse: true })] },
  'Spellbreaker of the Ice Barrier': { effects: [
    effect('Once per turn, you can send 1 "Ice Barrier" monster from your hand to the Graveyard. If you do, Spell Cards cannot be activated until the End Phase of your next turn, as long as this card remains face-up on the field.', [
      move(pick('hand', 'mine', { ...M, named: 'Ice Barrier' }), GY), { do: 'lockBoth', kind: 'noSpells', turns: [0, 1, 2], ifDone: true, say: 'Until the End Phase of your next turn, neither player can activate Spell Cards' }], { ...once(), ...MAIN })] },
  'ZS - Vanish Sage': some('If a monster you control is banished', [
    effect('If a monster(s) you control is banished during the Battle Phase: You can banish this card from the field, then target 1 of those banished monsters; Special Summon it, and if you do, banish 1 monster your opponent controls that has 3000 or less ATK.', [
      move(SELF, 'banished', cost), summon(pick('banished', 'mine', { ...M, bannedNow: true }, { target: true, notSelf: true })), move(pick('monsters', 'theirs', { ...UP, atkMax: 3000 }), 'banished', { ifDone: true })], {
      whenText: 'when a monster you control is banished during the Battle Phase', limit: { hard: true, per: 'turn', shared: 'use', index: 0 } })]),
  'Spellbook of Fate': { effects: [
    fate(1, 'Return 1 Set Spell/Trap Card on the field to the hand.', move(pick('spelltraps', 'either', { kind: 'spelltrap', faceDown: true }, { notSelf: true }), 'hand')),
    fate(2, 'Change 1 monster on the field to face-down Defense Position.', { do: 'position', pick: pick('monsters', 'either', UP), to: 'set' }),
    fate(2, 'Change 1 monster on the field to face-up Attack Position.', { do: 'position', pick: pick('monsters', 'either', { ...M, defensePosition: true }), to: 'attack' }),
    fate(3, 'Banish 1 card your opponent controls.', move(pick(FIELD, 'theirs', CARD), 'banished'))] },
  'Train Connection': some(['Must be equipped to an EARTH Machine-Type', "The equipped monster's ATK becomes double", 'Other monsters you control cannot attack'], [
    spell('Banish 2 Level 10 or higher Machine-Type monsters from your Graveyard; equip this card to an EARTH Machine-Type monster.', [
      move(pick(GY, 'mine', { ...M, race: 'Machine', levelMin: 10 }, { n: 2 }), 'banished', cost), { do: 'equipSelf', pick: target('mine', { race: 'Machine', attribute: 'EARTH' }), say: 'Equip this card to 1 EARTH Machine monster' }])]),
  'Madolche Chickolates': some('Once per turn, when the battle position', [
    effect('Once per turn, when the battle position of a "Madolche" monster(s) you control is changed (and is now face-up): You can target 1 monster on the field; change it to face-up Defense Position, and if you do, unless it is a "Madolche" monster, it cannot attack, also its effects are negated.', [
      { do: 'position', pick: pick('monsters', 'either', { ...M, notDefenseUp: true }, { target: true }), to: 'defense' },
      { do: 'negate', pick: all('monsters', 'either', { ...UP, exceptNamed: 'Madolche' }, { amongLast: true }), noAttack: true, ifDone: true, say: 'Unless it is a "Madolche" monster, it can\'t attack and its effects are negated' }], {
      ...once(), whenText: 'when the battle position of a face-up "Madolche" monster you control is changed' })]),
  'Number 43: Manipulator of Souls': some('Once per turn, when you gain LP', [
    effect('Once per turn, when you gain LP: You can make this card gain an equal amount of ATK, also inflict that much damage to your opponent.', [
      stats('self', 0, 0, null, { ofDamage: { atk: 1 }, say: 'This card gains ATK equal to the LP you gained' }), { do: 'lp', who: 'opponent', amount: 0, ofDamage: -1, say: 'Inflict damage to your opponent equal to the LP you gained' }], { ...once(1), whenText: 'when you gain Life Points' })]),
  'Gilford the Legend': some('When this card is Normal Summoned', [
    effect('When this card is Normal Summoned: You can equip as many Equip Spell Cards from your Graveyard as possible to a Warrior-Type monster you control.', [
      { do: 'choose', pick: pick('monsters', 'mine', { ...UP, race: 'Warrior' }, { selfToo: true }), say: 'Choose the Warrior monster to equip' },
      { do: 'equipTo', onLast: true, pick: pick(GY, 'mine', { kind: 'spell', sub: 'Equip' }, { n: 5, upTo: true }), say: 'Equip it with Equip Spell Cards from your Graveyard' }], { trigger: 'summoned', how: 'normal' })]),
  'ZW - Leo Arms': some('During your Battle Phase, if a monster attacked', [
    effect('During your Battle Phase, if a monster attacked this turn while equipped with this card: You can send this Equip Card to the Graveyard; that monster can make a second attack, on an opponent\'s monster, during this Battle Phase.', [
      { do: 'choose', pick: HOST, say: 'Choose the equipped monster' }, move({ ...SELF, from: ['spelltraps'] }, GY, cost),
      { do: 'attackTwice', pick: target('either'), sameTarget: true, say: 'It can make a second attack this Battle Phase' }, { do: 'mark', pick: target('either'), sameTarget: true, set: { noDirectTurn: 'turn' }, say: 'That attack must be on a monster' }], {
      from: ['spelltraps'], timing: { turn: 'mine', phases: ['battle'] }, ownNeeds: { hostAttacked: true } })]),
  'Ritual of Destruction': some(['During your Main Phase, you can banish', 'During your Main Phase, you can remove', 'If you do, during this turn'], [
    effect('During your Main Phase, you can banish this card from your Graveyard. If you do, during this turn, any monster destroyed by battle with a Ritual Monster you control is returned to the top of the Deck instead of being sent to the Graveyard.', [
      move(BACK, 'banished'), { do: 'turnLock', kind: 'ritualToDeck', ifDone: true, say: 'This turn, monsters your Ritual Monsters destroy by battle go to the top of the Deck' }], { from: [GY], ...MAIN })]),
  'Alien Hypno': some('During your Main Phase, you can select 1', [
    effect('During your Main Phase, you can select 1 monster your opponent controls with an A-Counter, and take control of it while this card is on the field.', [
      move(pick('monsters', 'theirs', { ...M, aCounter: true }), 'field', { control: true, position: 'keep', whileFaceUp: true })], MAIN)]),
  'Wild Tornado': some('Target 1 face-up card in the Spell & Trap Zone', [
    spell("Target 1 face-up Spell/Trap your opponent controls; destroy it, then your opponent can Set 1 Spell/Trap from their hand.", [
      destroy(pick('spelltraps', 'theirs', { ...CARD, faceUp: true }, { target: true })),
      { do: 'theirStep', theyMay: true, ifDone: true, step: { do: 'placeSpell', set: true, pick: pick('hand', 'mine', { kind: 'spelltrap' }), say: 'Set 1 Spell/Trap from your hand' }, say: 'Your opponent can Set 1 Spell/Trap from their hand' }], { choice: 'tornado' }),
    spell('Target 1 other face-up Spell/Trap you control; destroy it, then you can Set 1 Spell/Trap from your hand.', [
      destroy(pick('spelltraps', 'mine', { ...CARD, faceUp: true }, { target: true, notSelf: true })), { do: 'choose', pick: pick('hand', 'mine', { kind: 'spelltrap' }), optional: true, ifDone: true, say: 'You can Set 1 Spell/Trap from your hand' },
      { do: 'placeSpell', set: true, ifDone: true, pick: pick('hand', 'mine', { kind: 'spelltrap' }, { amongLast: true }), say: 'Set it' }], { choice: 'tornado' })]),
};
